# PRD: Fix Content Script Injection in Batch Extraction

## Problema Actual

Al ejecutar extracción batch, las pestañas se crean pero el content script no responde:
```
"Could not establish connection. Receiving end does not exist."
```

### Causa Raíz

El `manifest.json` define `content_scripts` con `run_at: "document_idle"`, lo cual inyecta automáticamente el script cuando el **usuario** navega. Sin embargo, cuando creamos tabs programáticamente con `chrome.tabs.create()`:

1. El content script puede no estar inyectado aún cuando llamamos `sendMessage()`
2. El timing de `document_idle` no garantiza que el script esté listo
3. La extensión usa `activeTab` permission que solo aplica a la pestaña activa del usuario

## Solución: Inyección Programática con `chrome.scripting.executeScript()`

En lugar de depender de la inyección automática, inyectaremos el content script manualmente usando la API `chrome.scripting`.

---

## Plan de Implementación

### Paso 1: Verificar permisos en manifest.json

**Archivo:** `/Users/gabrielguilamo/DGII Extractor/manifest.json`

El manifest ya tiene los permisos necesarios:
- `"scripting"` - permite usar `chrome.scripting.executeScript()`
- `"host_permissions": ["*://*.dgii.gov.do/*"]` - permite inyectar en páginas DGII

**No se requieren cambios en manifest.json.**

### Paso 2: Crear función de inyección en background.js

**Archivo:** `/Users/gabrielguilamo/DGII Extractor/background.js`

Agregar función para inyectar el content script y extraer datos en un solo paso:

```javascript
/**
 * Inyecta el content script y extrae datos de una pestaña
 * @param {number} tabId - ID de la pestaña
 * @returns {Promise<Object>} Resultado de la extracción
 */
async function injectAndExtract(tabId) {
    try {
        // Inyectar el content script programáticamente
        await chrome.scripting.executeScript({
            target: { tabId: tabId },
            files: ['content/extractor.js']
        });

        // Pequeña pausa para asegurar que el script se inicializó
        await new Promise(resolve => setTimeout(resolve, 500));

        // Ahora enviar mensaje para extraer datos
        return await extractFromTabAsync(tabId);
    } catch (error) {
        return {
            success: false,
            error: `Error inyectando script: ${error.message}`
        };
    }
}
```

### Paso 3: Modificar handleBatchExtraction() para usar inyección

**Archivo:** `/Users/gabrielguilamo/DGII Extractor/background.js`

Reemplazar la llamada a `extractFromTabAsync()` con `injectAndExtract()`:

```javascript
async function handleBatchExtraction(declarations, sendResponse) {
    if (batchState.isRunning) {
        sendResponse({ success: false, error: 'Ya hay una extracción en progreso' });
        return;
    }

    // Inicializar estado
    batchState = {
        isRunning: true,
        currentIndex: 0,
        total: declarations.length,
        results: [],
        errors: [],
        extractionId: Date.now().toString()
    };

    // Guardar estado inicial
    await saveBatchState();

    sendResponse({
        success: true,
        message: 'Extracción iniciada',
        extractionId: batchState.extractionId
    });

    // Procesar cada declaración secuencialmente
    for (let i = 0; i < declarations.length && batchState.isRunning; i++) {
        batchState.currentIndex = i;
        const declaration = declarations[i];

        try {
            // Notificar progreso
            notifyProgress(i, declarations.length, declaration.periodo);

            // Verificar que tenemos URL
            if (!declaration.url) {
                throw new Error('No se pudo extraer URL del documento');
            }

            // Abrir pestaña con la URL extraída directamente
            const newTab = await chrome.tabs.create({
                url: declaration.url,
                active: false
            });

            // Esperar a que cargue la página
            await waitForTabLoad(newTab.id);

            // CAMBIO: Inyectar script y extraer datos
            const result = await injectAndExtract(newTab.id);

            if (result.success) {
                batchState.results.push({
                    periodo: declaration.periodo,
                    tipo: declaration.tipo,
                    data: result.data
                });
            } else {
                batchState.errors.push({
                    periodo: declaration.periodo,
                    url: declaration.url,
                    error: result.error || 'Error desconocido'
                });
            }

            // Cerrar pestaña
            await chrome.tabs.remove(newTab.id);

            // Guardar progreso
            await saveBatchState();

        } catch (error) {
            batchState.errors.push({
                periodo: declaration.periodo,
                url: declaration.url,
                error: error.message
            });
        }
    }

    batchState.isRunning = false;
    await saveBatchState();

    // Notificar finalización
    notifyComplete();
}
```

---

## Archivos a Modificar

| Archivo | Cambios |
|---------|---------|
| `background.js` | 1. Agregar función `injectAndExtract()` |
|                 | 2. Modificar `handleBatchExtraction()` para usar `injectAndExtract()` en lugar de `extractFromTabAsync()` |

---

## Código Completo de background.js Actualizado

```javascript
/**
 * DGII Extractor v2.0 - Background Service Worker
 * Coordina la extracción batch de múltiples formularios IT1
 */

// Estado de la extracción batch
let batchState = {
    isRunning: false,
    currentIndex: 0,
    total: 0,
    results: [],
    errors: [],
    extractionId: null
};

/**
 * Maneja mensajes desde el popup y content scripts
 */
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    switch (request.action) {
        case 'startBatchExtraction':
            handleBatchExtraction(request.declarations, sendResponse);
            return true;

        case 'getBatchStatus':
            sendResponse({
                isRunning: batchState.isRunning,
                currentIndex: batchState.currentIndex,
                total: batchState.total,
                results: batchState.results.length,
                errors: batchState.errors.length
            });
            break;

        case 'cancelBatchExtraction':
            batchState.isRunning = false;
            sendResponse({ success: true, message: 'Extracción cancelada' });
            break;

        case 'getBatchResults':
            sendResponse({
                results: batchState.results,
                errors: batchState.errors,
                extractionId: batchState.extractionId
            });
            break;

        case 'extractFromTab':
            extractFromTab(request.tabId, sendResponse);
            return true;

        default:
            sendResponse({ success: false, error: 'Acción no reconocida' });
    }
});

/**
 * Inyecta el content script y extrae datos de una pestaña
 * @param {number} tabId - ID de la pestaña
 * @returns {Promise<Object>} Resultado de la extracción
 */
async function injectAndExtract(tabId) {
    try {
        // Inyectar el content script programáticamente
        await chrome.scripting.executeScript({
            target: { tabId: tabId },
            files: ['content/extractor.js']
        });

        // Pequeña pausa para asegurar que el script se inicializó
        await new Promise(resolve => setTimeout(resolve, 500));

        // Ahora enviar mensaje para extraer datos
        return await extractFromTabAsync(tabId);
    } catch (error) {
        return {
            success: false,
            error: `Error inyectando script: ${error.message}`
        };
    }
}

/**
 * Inicia la extracción batch de múltiples declaraciones
 * @param {Array} declarations - Lista de declaraciones a extraer
 * @param {Function} sendResponse - Callback para respuesta
 */
async function handleBatchExtraction(declarations, sendResponse) {
    if (batchState.isRunning) {
        sendResponse({ success: false, error: 'Ya hay una extracción en progreso' });
        return;
    }

    // Inicializar estado
    batchState = {
        isRunning: true,
        currentIndex: 0,
        total: declarations.length,
        results: [],
        errors: [],
        extractionId: Date.now().toString()
    };

    // Guardar estado inicial
    await saveBatchState();

    sendResponse({
        success: true,
        message: 'Extracción iniciada',
        extractionId: batchState.extractionId
    });

    // Procesar cada declaración secuencialmente
    for (let i = 0; i < declarations.length && batchState.isRunning; i++) {
        batchState.currentIndex = i;
        const declaration = declarations[i];

        try {
            // Notificar progreso
            notifyProgress(i, declarations.length, declaration.periodo);

            // Verificar que tenemos URL
            if (!declaration.url) {
                throw new Error('No se pudo extraer URL del documento');
            }

            // Abrir pestaña con la URL extraída directamente
            const newTab = await chrome.tabs.create({
                url: declaration.url,
                active: false
            });

            // Esperar a que cargue la página
            await waitForTabLoad(newTab.id);

            // Inyectar script y extraer datos
            const result = await injectAndExtract(newTab.id);

            if (result.success) {
                batchState.results.push({
                    periodo: declaration.periodo,
                    tipo: declaration.tipo,
                    data: result.data
                });
            } else {
                batchState.errors.push({
                    periodo: declaration.periodo,
                    url: declaration.url,
                    error: result.error || 'Error desconocido'
                });
            }

            // Cerrar pestaña
            await chrome.tabs.remove(newTab.id);

            // Guardar progreso
            await saveBatchState();

        } catch (error) {
            batchState.errors.push({
                periodo: declaration.periodo,
                url: declaration.url,
                error: error.message
            });
        }
    }

    batchState.isRunning = false;
    await saveBatchState();

    // Notificar finalización
    notifyComplete();
}

/**
 * Espera a que una pestaña termine de cargar
 * @param {number} tabId - ID de la pestaña
 * @param {number} timeout - Timeout en ms (default 30s)
 */
function waitForTabLoad(tabId, timeout = 30000) {
    return new Promise((resolve, reject) => {
        const startTime = Date.now();

        const checkTab = async () => {
            try {
                const tab = await chrome.tabs.get(tabId);

                if (tab.status === 'complete') {
                    // Esperar un poco más para que el DOM esté listo
                    setTimeout(resolve, 1000);
                    return;
                }

                if (Date.now() - startTime > timeout) {
                    reject(new Error('Timeout esperando carga de página'));
                    return;
                }

                setTimeout(checkTab, 500);
            } catch (error) {
                reject(error);
            }
        };

        checkTab();
    });
}

/**
 * Extrae datos de una pestaña específica
 * @param {number} tabId - ID de la pestaña
 */
function extractFromTabAsync(tabId) {
    return new Promise((resolve) => {
        chrome.tabs.sendMessage(tabId, { action: 'extractIT1Data' }, (response) => {
            if (chrome.runtime.lastError) {
                resolve({
                    success: false,
                    error: chrome.runtime.lastError.message
                });
                return;
            }
            resolve(response || { success: false, error: 'Sin respuesta del content script' });
        });
    });
}

/**
 * Extrae datos de una pestaña (para llamadas desde popup)
 */
async function extractFromTab(tabId, sendResponse) {
    const result = await extractFromTabAsync(tabId);
    sendResponse(result);
}

/**
 * Guarda el estado de la extracción batch en storage
 */
async function saveBatchState() {
    await chrome.storage.local.set({
        batchState: {
            ...batchState,
            lastUpdate: Date.now()
        }
    });
}

/**
 * Notifica el progreso al popup
 */
function notifyProgress(current, total, periodo) {
    chrome.runtime.sendMessage({
        type: 'batchProgress',
        current: current + 1,
        total,
        periodo
    }).catch(() => {
        // Popup puede estar cerrado, ignorar error
    });
}

/**
 * Notifica la finalización de la extracción
 */
function notifyComplete() {
    chrome.runtime.sendMessage({
        type: 'batchComplete',
        results: batchState.results.length,
        errors: batchState.errors.length
    }).catch(() => {
        // Popup puede estar cerrado, ignorar error
    });
}

/**
 * Limpia datos de extracción antiguos (>24h)
 */
async function cleanupOldData() {
    const data = await chrome.storage.local.get('batchState');
    if (data.batchState && data.batchState.lastUpdate) {
        const age = Date.now() - data.batchState.lastUpdate;
        const maxAge = 24 * 60 * 60 * 1000; // 24 horas

        if (age > maxAge) {
            await chrome.storage.local.remove('batchState');
        }
    }
}

// Limpiar datos antiguos al iniciar
cleanupOldData();
```

---

## Verificación

1. **Recargar extensión** en `chrome://extensions`
2. **Ir a página de lista** `ListaDocumentos.aspx`
3. **Seleccionar 1-2 declaraciones** en el popup
4. **Hacer clic en Extraer**
5. **Verificar**:
   - Las pestañas deben abrirse
   - El content script debe inyectarse
   - Los datos deben extraerse
   - Las pestañas deben cerrarse
6. **Descargar JSON** y verificar datos

---

## Notas Técnicas

- `chrome.scripting.executeScript()` inyecta el script incluso si ya existe (el IIFE lo protege de duplicados)
- El permiso `scripting` ya está en el manifest
- `host_permissions` para `*://*.dgii.gov.do/*` permite la inyección
- La pausa de 500ms después de inyectar asegura que los listeners estén registrados
