# CLAUDE.md - DGII Extractor v2.0

## Descripción del Proyecto

Extensión de Chrome para extraer datos de formularios IT1 (ITBIS) desde la Oficina Virtual de la DGII de República Dominicana.

**v2.0** añade soporte para:
- Selector de meses en página de lista de declaraciones
- Extracción batch de múltiples formularios
- Barra de progreso visual
- Descarga de resultados consolidados

## Arquitectura

```
DGII Extractor/
├── manifest.json              # Configuración Manifest V3
├── background.js              # Service worker - coordinación batch
├── content/
│   └── extractor.js           # Content script - detección y extracción
├── popup/
│   ├── popup.html             # UI del popup (modos lista/formulario)
│   └── popup.js               # Lógica del popup
├── schemas/
│   └── IT1.json               # Schema de validación JSON
├── icons/                     # Iconos de la extensión
├── scripts/ralph/
│   ├── prd.json               # User Stories con estado
│   ├── prompt.md              # Instrucciones Ralph Loop
│   └── progress.txt           # Log de progreso
├── PRD_Extension_DGII_Extractor.md
└── CLAUDE.md                  # Este archivo
```

## URLs Soportadas

| Tipo | URL Pattern | Modo |
|------|-------------|------|
| Lista ITBIS | `dgii.gov.do/ofv/declaraciones/ITBIS/IT1/consulta/default.aspx` | Lista |
| Lista Alt | `dgii.gov.do/ofv/CCContribuyente/SaldoImpuesto.aspx?impu=...` | Lista |
| Lista Docs | `dgii.gov.do/ofv/Documentos/ListaDocumentos.aspx?tipo=...&codigo=...&periodo=...` | Lista |
| Formulario IT1 | `dgii.gov.do/ofv/Documentos/admDocumentos.aspx?modo=...&numdoc=...` | Formulario |

## Detección de Tipo de Página

```javascript
// En content/extractor.js

function isListPage() {
    const url = window.location.href;
    return url.includes('consulta/default.aspx') ||
           url.includes('SaldoImpuesto.aspx') ||
           url.includes('ListaDocumentos.aspx');
}

function isIT1Page() {
    const url = window.location.href;
    if (!url.includes('admDocumentos.aspx')) return false;
    return document.querySelectorAll('input[id^="cas"]').length > 0;
}

function getPageType() {
    if (isListPage()) return 'list';
    if (isIT1Page()) return 'form';
    return 'unknown';
}
```

## Selectores CSS - Formulario IT1 (CONFIRMADOS)

```javascript
// Extraer inputs CAS (93 campos)
document.querySelectorAll('input[id^="cas"]')

// Extraer selects CAS (2 campos)
document.querySelectorAll('select[id^="cas"]')

// Metadatos
document.getElementById('txtRncCed')    // RNC
document.getElementById('txtRazSoc')    // Razón Social
document.getElementById('txtPeriodo')   // Período
document.getElementById('txtTipDec')    // Tipo de Declaración
```

## Selectores CSS - Lista de Declaraciones (CONFIRMADOS)

**Selectores verificados para ListaDocumentos.aspx:**

```javascript
// En content/extractor.js - extractDeclarationsList()

// Tabla principal
const table = document.querySelector('#ctl00_ContentPlaceHolder1_dgDeclaraciones') ||
              document.querySelector('table.mGrid');

// Estructura de la tabla:
// - Fila 0: Paginación (colspan=7)
// - Fila 1: Headers (clase 'theader')
// - Filas 2+: Datos (alternan entre vacía y 'alt')

// Columnas:
// | 0 | Anexos (link a ListaDocumentos.aspx)
// | 1 | Ver (link javascript:mostrarDeclaracion(...))
// | 2 | Número de documento
// | 3 | Periodo (YYYYMM)
// | 4 | Fecha Presentación (DD/MM/YYYY)
// | 5 | DJ Sustituida
// | 6 | Rect. DGII

// El enlace "Ver" abre nueva pestaña con admDocumentos.aspx
```

**Nota:** El enlace "Ver" usa `javascript:mostrarDeclaracion(...)` que abre una nueva pestaña, por lo que se usa `clickVerLink()` para simular el clic y `waitForNewTab()` para capturar la pestaña nueva.

## Comunicación entre Componentes

```
┌─────────┐     chrome.tabs.sendMessage      ┌─────────────┐
│ Popup   │ ────────────────────────────────►│ Content     │
│         │◄────────────────────────────────│ Script      │
└─────────┘     sendResponse                 └─────────────┘
     │                                              │
     │ chrome.runtime.sendMessage                   │
     ▼                                              │
┌─────────────┐                                     │
│ Background  │◄────────────────────────────────────┘
│ (Service    │  chrome.runtime.sendMessage
│  Worker)    │
└─────────────┘
```

### Acciones del Content Script

| Acción | Descripción |
|--------|-------------|
| `getPageStatus` | Retorna tipo de página y estadísticas |
| `getPageType` | Retorna 'list', 'form', o 'unknown' |
| `extractIT1Data` | Extrae datos del formulario IT1 |
| `extractDeclarationsList` | Extrae lista de declaraciones |
| `ping` | Verifica que el content script está activo |

### Acciones del Background Script

| Acción | Descripción |
|--------|-------------|
| `startBatchExtraction` | Inicia extracción batch |
| `getBatchStatus` | Retorna estado del batch actual |
| `cancelBatchExtraction` | Cancela batch en progreso |
| `getBatchResults` | Retorna resultados del batch |

## Formato de Salida JSON

### Extracción Individual (v1.0)

```json
{
  "metadata": {
    "rnc": "123456789",
    "razonSocial": "EMPRESA SRL",
    "periodo": "202501",
    "tipoDeclaracion": "Normal",
    "fechaExtraccion": "2025-01-27T12:00:00.000Z",
    "version": "2.0.0"
  },
  "casillas": {
    "cas001": "1500000.00",
    "cas002": "270000.00",
    ...
  }
}
```

### Extracción Batch (v2.0)

```json
{
  "batchMetadata": {
    "rnc": "123456789",
    "razonSocial": "EMPRESA SRL",
    "fechaExtraccion": "2025-01-27T12:00:00.000Z",
    "periodoDesde": "202401",
    "periodoHasta": "202501",
    "totalPeriodos": 13,
    "exitosos": 12,
    "fallidos": 1,
    "version": "2.0.0"
  },
  "declaraciones": [
    {
      "periodo": "202401",
      "tipo": "Normal",
      "metadata": { ... },
      "casillas": { ... }
    },
    ...
  ],
  "errores": [
    {
      "periodo": "202407",
      "url": "...",
      "error": "Timeout esperando carga de página"
    }
  ]
}
```

## Gotchas y Advertencias

1. **Parámetros Base64**: Los parámetros `modo` y `numdoc` en URLs están codificados en Base64
2. **Sesión requerida**: La extensión solo funciona con sesión activa en DGII
3. **IDs de casillas**: No son secuenciales (ej: cas001, cas002, cas016, cas1003)
4. **Total de campos**: 93 inputs + 2 selects = 95 casillas totales
5. **Selectores de lista**: ⚠️ Son especulativos, verificar en página real
6. **Timeout batch**: 30 segundos por formulario, ajustar en `background.js` si es necesario

## Comandos de Debug (Consola del navegador)

### En página de formulario (admDocumentos.aspx)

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

### En página de lista (consulta/default.aspx)

```javascript
// Buscar tablas
document.querySelectorAll('table');

// Ver estructura de tabla encontrada
const table = document.querySelector('table');
console.log('Filas:', table?.rows?.length);
console.log('Primera fila:', table?.rows[0]?.innerHTML);

// Buscar enlaces a documentos
document.querySelectorAll('a[href*="admDocumentos"]');
document.querySelectorAll('a[href*="numdoc"]');
```

## User Stories Implementadas

### v1.0 (Extracción Individual)
- Detectar página de formulario IT1
- Extraer valores de casillas CAS
- Extraer metadatos del documento
- Interfaz de usuario del popup
- Exportar datos a JSON

### v2.0 (Extracción Batch)
- Detectar página de lista de declaraciones
- Extraer lista de declaraciones disponibles
- UI con selector de meses y checkboxes
- Background script para navegación automática
- Extracción secuencial de múltiples formularios
- Barra de progreso visual
- Descarga de resultados batch consolidados
- Manejo de errores robusto

## Referencias

- [Chrome Extensions Manifest V3](https://developer.chrome.com/docs/extensions/mv3/)
- [Content Scripts](https://developer.chrome.com/docs/extensions/mv3/content_scripts/)
- [Service Workers](https://developer.chrome.com/docs/extensions/mv3/service_workers/)
- [DGII Oficina Virtual](https://dgii.gov.do/ofv)
