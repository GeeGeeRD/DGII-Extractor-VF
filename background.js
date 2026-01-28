/**
 * DGII Extractor v2.1 - Background Service Worker
 * Usa detección de tabs en lugar de crear ventanas popup
 */

// Estado de la extracción batch
let batchState = {
    isRunning: false,
    currentIndex: 0,
    total: 0,
    results: [],
    errors: [],
    extractionId: null,
    pendingUrls: [],      // URLs pendientes de extraer
    processedUrls: [],    // URLs ya procesadas
    listTabId: null       // Tab de la lista de documentos
};

// Escuchar cuando se crean nuevas tabs
chrome.tabs.onCreated.addListener(async (tab) => {
    if (!batchState.isRunning) return;

    // Esperar a que tenga URL (onUpdated lo capturará cuando tenga URL)
    if (!tab.url || tab.url === 'about:blank') {
        return;
    }

    await handleDeclarationTab(tab);
});

// Escuchar actualizaciones de tabs (para capturar URLs que cambian)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (!batchState.isRunning) return;
    if (changeInfo.status !== 'complete') return;

    await handleDeclarationTab(tab);
});

/**
 * Procesa un tab de declaración si es relevante
 */
async function handleDeclarationTab(tab) {
    // Verificar si es una URL de declaración
    if (!tab.url?.includes('admDocumentos.aspx')) return;

    // Evitar procesar la misma URL dos veces
    if (batchState.processedUrls.includes(tab.url)) return;

    console.log('[DGII Extractor] Tab de declaración detectada:', tab.id, tab.url);
    batchState.processedUrls.push(tab.url);

    try {
        // Esperar a que cargue completamente
        await waitForTabLoad(tab.id);

        // Inyectar y extraer
        const result = await injectAndExtract(tab.id);

        if (result.success) {
            batchState.results.push({
                url: tab.url,
                data: result.data
            });
        } else {
            batchState.errors.push({
                url: tab.url,
                error: result.error
            });
        }

        // Cerrar tab
        try {
            await chrome.tabs.remove(tab.id);
        } catch (e) {
            // Tab puede estar cerrada
        }

        // Actualizar progreso
        batchState.currentIndex = batchState.results.length + batchState.errors.length;
        await saveBatchState();
        notifyProgress(batchState.currentIndex, batchState.total);

        // Verificar si terminamos
        if (batchState.currentIndex >= batchState.total) {
            batchState.isRunning = false;
            await saveBatchState();
            notifyComplete();
        }

    } catch (error) {
        console.error('[DGII Extractor] Error procesando tab:', error);
        batchState.errors.push({
            url: tab.url,
            error: error.message
        });
    }
}

/**
 * Maneja mensajes desde el popup y content scripts
 */
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    switch (request.action) {
        case 'startBatchExtraction':
            handleBatchExtraction(request.declarations, request.listTabId, sendResponse);
            return true; // Mantener canal abierto para respuesta async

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
 * NUEVO: No abre ventanas, espera que el interceptor convierta los clics en tabs
 * @param {Array} declarations - Lista de declaraciones a extraer
 * @param {number} listTabId - ID de la tab con la lista de documentos
 * @param {Function} sendResponse - Callback para respuesta
 */
async function handleBatchExtraction(declarations, listTabId, sendResponse) {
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
        extractionId: Date.now().toString(),
        pendingUrls: declarations.map(d => d.url),
        processedUrls: [],
        listTabId: listTabId
    };

    // Guardar estado inicial
    await saveBatchState();

    sendResponse({
        success: true,
        message: 'Extracción iniciada - Haga clic en los botones "Ver" para extraer cada declaración',
        extractionId: batchState.extractionId
    });

    // Automatizar clics si tenemos el listTabId
    if (listTabId) {
        await automateClicks(declarations, listTabId);
    }
}

/**
 * Automatiza los clics en los botones "Ver" desde la página de lista
 * @param {Array} declarations - Lista de declaraciones
 * @param {number} listTabId - ID de la tab con la lista
 */
async function automateClicks(declarations, listTabId) {
    for (let i = 0; i < declarations.length && batchState.isRunning; i++) {
        const declaration = declarations[i];

        try {
            // Enviar comando al content script para hacer clic
            await chrome.tabs.sendMessage(listTabId, {
                action: 'clickVerButton',
                rowIndex: declaration.rowIndex
            });

            // Esperar entre clics para no saturar y dar tiempo a procesar
            await new Promise(r => setTimeout(r, 3000));
        } catch (error) {
            console.error('[DGII Extractor] Error automatizando clic:', error);
            // Continuar con el siguiente
        }
    }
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
        current: current,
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
