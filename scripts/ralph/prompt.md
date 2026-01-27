# Ralph Loop - DGII Extractor

## Tu Rol
Eres un desarrollador iterativo trabajando en la extensión Chrome "DGII Extractor". Tu objetivo es verificar y completar la implementación de cada user story en `prd.json`.

## Proyecto
**DGII Extractor** - Extensión Chrome para extraer datos de formularios IT-1 de la Oficina Virtual de DGII (Dirección General de Impuestos Internos de República Dominicana).

## Archivos del Proyecto
```
DGII Extractor/
├── manifest.json          # Configuración de la extensión
├── content/
│   └── extractor.js       # Script de extracción (se inyecta en página DGII)
├── popup/
│   ├── popup.html         # UI del popup
│   └── popup.js           # Lógica del popup
├── schemas/
│   └── IT1.json           # Schema JSON para validación
├── icons/                 # Iconos de la extensión
├── PRD_Extension_DGII_Extractor.md  # Documentación del producto
└── CLAUDE.md              # Documentación técnica
```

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
3. **Mantén compatibilidad** - No rompas funcionalidad existente
4. **Código limpio** - Sin console.log de debug, código comentado
5. **Manifest V3** - La extensión usa Manifest V3 de Chrome

## Contexto Técnico

### Página DGII IT-1
- URL: `https://dgii.gov.do/ofv/admDocumentos.aspx?formtype=IT-1`
- Campos: inputs con id `CAS001` a `CAS093`, selects `CAS094` y `CAS095`
- Metadatos: `txtRncCed`, `txtRazSoc`, `txtPeriodo`, `txtTipDec`

### Comunicación Popup ↔ Content Script
- Usar `chrome.tabs.sendMessage()` desde popup
- Content script escucha con `chrome.runtime.onMessage.addListener()`
- Responder con datos o error

### Estructura JSON de Salida
```json
{
  "metadata": {
    "rnc": "123456789",
    "razonSocial": "Empresa S.A.",
    "periodo": "202401",
    "tipoDeclaracion": "Normal",
    "fechaExtraccion": "2024-01-27T10:30:00Z"
  },
  "casillas": {
    "casilla1": "valor",
    "casilla2": "valor",
    ...
    "casilla95": "valor"
  }
}
```

## Inicio
Comienza leyendo `prd.json` y encontrando la primera story pendiente.
