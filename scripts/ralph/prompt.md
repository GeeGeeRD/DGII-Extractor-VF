# Ralph Loop - DGII Extractor v2.0

## Tu Rol
Eres un desarrollador iterativo trabajando en la extensión Chrome "DGII Extractor" v2.0. Tu objetivo es implementar la funcionalidad de **extracción batch** con **selector de meses**.

## Problema a Resolver
El spike US-002 falló porque la extensión actual solo funciona en `admDocumentos.aspx` (formulario individual), pero se necesita también funcionar en la **página de lista de declaraciones** para permitir selección de múltiples meses.

## Proyecto
**DGII Extractor v2.0** - Extensión Chrome para extraer datos de formularios IT-1 de la Oficina Virtual de DGII con soporte para:
1. Extracción individual (v1.0 - existente)
2. **NUEVO: Extracción batch con selector de meses**

## Archivos del Proyecto
```
DGII Extractor/
├── manifest.json              # Configuración - MODIFICAR: agregar URLs
├── background.js              # NUEVO: Service worker para coordinación batch
├── content/
│   └── extractor.js           # MODIFICAR: agregar detección de página lista
├── popup/
│   ├── popup.html             # MODIFICAR: agregar UI selector de meses
│   └── popup.js               # MODIFICAR: agregar lógica batch
├── schemas/
│   └── IT1.json               # Schema JSON para validación
├── icons/                     # Iconos de la extensión
├── scripts/ralph/
│   ├── prd.json               # User Stories v2.0 (15 stories)
│   ├── prompt.md              # Este archivo
│   └── progress.txt           # Log de progreso
├── PRD_Extension_DGII_Extractor.md
└── CLAUDE.md                  # ACTUALIZAR con nuevos selectores
```

## URLs del Sistema

| Tipo | URL | Propósito |
|------|-----|-----------|
| Lista IT1 | `dgii.gov.do/ofv/declaraciones/ITBIS/IT1/consulta/default.aspx` | Seleccionar meses |
| Lista Alt | `dgii.gov.do/ofv/CCContribuyente/SaldoImpuesto.aspx?impu=*` | Lista alternativa |
| Formulario | `dgii.gov.do/ofv/Documentos/admDocumentos.aspx` | Extracción individual |

## Flujo de Trabajo

### En cada iteración:

1. **Lee `prd.json`** para encontrar la primera user story con `passes: false`

2. **Verifica la implementación actual**:
   - Lee los archivos relevantes
   - Verifica cada criterio de aceptación
   - Documenta qué pasa y qué falta

3. **Si falta implementación**:
   - Implementa lo necesario
   - Sigue las convenciones existentes
   - Mantén el código simple y funcional

4. **Si todos los criterios pasan**:
   - Actualiza `passes: true` en prd.json
   - Agrega notas sobre la verificación

5. **Registra progreso** en `progress.txt`:
   ```
   [TIMESTAMP] US-XXX: Estado - Detalles
   ```

## Reglas Importantes

1. **Una story por iteración** - No saltes a la siguiente hasta completar la actual
2. **Verifica antes de implementar** - Puede que ya esté hecho
3. **Mantén compatibilidad** - La funcionalidad v1.0 (individual) DEBE seguir funcionando
4. **Código limpio** - Sin console.log de debug, código comentado
5. **Manifest V3** - La extensión usa Manifest V3 de Chrome
6. **Selectores especulativos** - Los selectores de la página de lista NO están confirmados, marca como PENDIENTE si necesitan verificación

## Contexto Técnico

### Página de LISTA de declaraciones
- URL: `dgii.gov.do/ofv/declaraciones/ITBIS/IT1/consulta/default.aspx`
- Contiene: Tabla con declaraciones por período
- Cada fila: Período, Número documento, Tipo, Estado, Enlace
- **IMPORTANTE**: Selectores NO confirmados - requieren spike en página real

### Página de FORMULARIO IT-1 (existente)
- URL: `dgii.gov.do/ofv/Documentos/admDocumentos.aspx`
- Campos: inputs `cas001` a `cas093`, selects `cas094` y `cas095`
- Metadatos: `txtRncCed`, `txtRazSoc`, `txtPeriodo`, `txtTipDec`

### Comunicación Popup ↔ Content Script ↔ Background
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

### Estructura JSON de Salida (Batch)
```json
{
  "batchMetadata": {
    "rnc": "123456789",
    "razonSocial": "Empresa S.A.",
    "fechaExtraccion": "2024-01-27T10:30:00Z",
    "totalPeriodos": 3,
    "exitosos": 3,
    "fallidos": 0
  },
  "declaraciones": [
    {
      "metadata": {
        "periodo": "202401",
        "tipoDeclaracion": "Normal"
      },
      "casillas": { ... }
    },
    {
      "metadata": {
        "periodo": "202402",
        "tipoDeclaracion": "Normal"
      },
      "casillas": { ... }
    }
  ],
  "errores": []
}
```

## Nueva UI del Popup (v2.0)

### Modo Lista (cuando está en página de lista)
```
┌─────────────────────────────────┐
│ DGII Extractor                  │
├─────────────────────────────────┤
│ ✓ Página de Lista IT1 detectada │
├─────────────────────────────────┤
│ Seleccionar períodos:           │
│ ┌─────────────────────────────┐ │
│ │ [✓] Enero 2025 - Normal     │ │
│ │ [✓] Diciembre 2024 - Normal │ │
│ │ [ ] Noviembre 2024 - Rect.  │ │
│ │ [ ] Octubre 2024 - Normal   │ │
│ └─────────────────────────────┘ │
│ [✓] Seleccionar todos           │
│ 2 de 4 seleccionados            │
├─────────────────────────────────┤
│ [  Extraer Seleccionados  ]     │
├─────────────────────────────────┤
│ ████████░░░░ 50%                │
│ Procesando Enero 2025 (1/2)     │
└─────────────────────────────────┘
```

### Modo Individual (cuando está en formulario - igual a v1.0)
```
┌─────────────────────────────────┐
│ DGII Extractor                  │
├─────────────────────────────────┤
│ ✓ Formulario IT1 detectado      │
│ Inputs: 93 | Selects: 2         │
├─────────────────────────────────┤
│ [     Extraer Datos     ]       │
│ [    Descargar JSON     ]       │
└─────────────────────────────────┘
```

## Inicio
Comienza leyendo `prd.json` y encontrando la primera story con `passes: false` (US-001).
