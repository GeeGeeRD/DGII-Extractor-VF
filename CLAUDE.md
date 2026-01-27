# CLAUDE.md - DGII Extractor

## Descripción del Proyecto

Extensión de Chrome para extraer datos de formularios IT1 (ITBIS) desde la Oficina Virtual de la DGII de República Dominicana. Extrae valores de casillas CAS y los exporta en formato JSON.

## Arquitectura

```
DGII Extractor/
├── manifest.json              # Configuración Manifest V3
├── content/
│   └── extractor.js           # Content script - detección y extracción
├── popup/
│   ├── popup.html             # UI del popup
│   └── popup.js               # Lógica del popup
├── schemas/
│   └── IT1.json               # Schema de validación JSON
├── icons/                     # Iconos de la extensión
├── PRD_Extension_DGII_Extractor.md
└── CLAUDE.md                  # Este archivo
```

## URLs Importantes

| Página | URL Pattern |
|--------|-------------|
| Lista ITBIS | `dgii.gov.do/ofv/CCContribuyente/SaldoImpuesto.aspx?impu=...` |
| Formulario IT1 | `dgii.gov.do/ofv/Documentos/admDocumentos.aspx?modo=...&numdoc=...` |

## Selectores CSS Confirmados

```javascript
// Detectar si es formulario IT1
const isIT1Form = document.querySelectorAll('input[id^="cas"]').length > 0;

// Extraer inputs CAS (93 campos)
document.querySelectorAll('input[id^="cas"]')

// Extraer selects CAS (2 campos)
document.querySelectorAll('select[id^="cas"]')
```

## Código de Extracción

```javascript
function extractITBISFormData() {
    const result = {};

    document.querySelectorAll('input[id^="cas"]').forEach(input => {
        result[input.id] = input.value;
    });

    document.querySelectorAll('select[id^="cas"]').forEach(select => {
        result[select.id] = select.value;
    });

    return result;
}
```

## Comunicación Content Script ↔ Popup

```javascript
// En popup.js - Solicitar extracción
chrome.tabs.sendMessage(tabId, { action: 'extractIT1Data' }, (response) => {
    if (response.success) {
        // response.data contiene los datos extraídos
    }
});

// En extractor.js - Responder a solicitud
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'extractIT1Data') {
        const data = extractITBISFormData();
        sendResponse({ success: true, data });
    }
    return true; // Mantener canal abierto para respuesta async
});
```

## Detección de Página IT1

```javascript
function isIT1Page() {
    // Verificar URL
    const url = window.location.href;
    if (!url.includes('admDocumentos.aspx')) return false;

    // Verificar existencia de casillas CAS
    const casInputs = document.querySelectorAll('input[id^="cas"]');
    return casInputs.length > 0;
}
```

## Formato de Salida JSON

```json
{
  "metadata": {
    "rnc": "123456789",
    "razonSocial": "EMPRESA SRL",
    "periodo": "202501",
    "tipoDeclaracion": "Normal",
    "fechaExtraccion": "2025-01-27T12:00:00.000Z",
    "version": "1.0.0"
  },
  "casillas": {
    "cas001": "1500000.00",
    "cas002": "270000.00",
    ...
  }
}
```

## Gotchas y Advertencias

1. **Parámetros Base64**: Los parámetros `modo` y `numdoc` en URLs están codificados en Base64
2. **Sesión requerida**: La extensión solo funciona con sesión activa en DGII
3. **IDs de casillas**: No son secuenciales (ej: cas001, cas002, cas016, cas1003)
4. **Total de campos**: 93 inputs + 2 selects = 95 casillas totales

## Comandos de Debug (Consola del navegador)

```javascript
// Verificar cantidad de campos
console.log('Inputs:', document.querySelectorAll('input[id^="cas"]').length);
console.log('Selects:', document.querySelectorAll('select[id^="cas"]').length);

// Listar todos los IDs de casillas
Array.from(document.querySelectorAll('[id^="cas"]')).map(e => e.id);

// Extraer y mostrar datos
const data = {};
document.querySelectorAll('input[id^="cas"]').forEach(i => data[i.id] = i.value);
document.querySelectorAll('select[id^="cas"]').forEach(s => data[s.id] = s.value);
console.table(data);
```

## User Stories Implementadas

- **US-001**: Detectar página de formulario IT1 → `content/extractor.js`
- **US-002**: Extraer valores de casillas CAS → `content/extractor.js`
- **US-003**: Extraer metadatos del documento → `content/extractor.js`
- **US-004**: Interfaz de usuario del popup → `popup/popup.html`, `popup/popup.js`
- **US-005**: Exportar datos a JSON → `popup/popup.js`

## Referencias

- [Chrome Extensions Manifest V3](https://developer.chrome.com/docs/extensions/mv3/)
- [Content Scripts](https://developer.chrome.com/docs/extensions/mv3/content_scripts/)
- [DGII Oficina Virtual](https://dgii.gov.do/ofv)
