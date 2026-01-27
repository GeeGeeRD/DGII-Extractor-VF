# PRD: DGII Extractor - Extensión Chrome

## Resumen Ejecutivo

Extensión de Chrome para extraer datos de formularios IT1 (ITBIS) desde la **vista de consulta** de la Oficina Virtual de la DGII (Dirección General de Impuestos Internos) de República Dominicana.

**Objetivo**: Permitir a los usuarios exportar los valores de las casillas de declaraciones IT1 en formato JSON para su procesamiento posterior.

---

## Flujo de Navegación (ÚNICO FLUJO SOPORTADO)

```
Home (home.aspx)
  └── Consultas > Cuenta Corriente
        └── SaldoConsolidado.aspx
              └── Clic en "ITB" (ITBIS)
                    └── SaldoImpuesto.aspx?impu=... (LISTA DE DECLARACIONES)
                          └── Clic en número de documento
                                └── admDocumentos.aspx?modo=...&numdoc=... (FORMULARIO IT1)
```

**IMPORTANTE**: Solo se soporta este flujo de consulta. NO se implementará nada relacionado con "Declaración Interactiva".

---

## URLs del Sistema

| Página | URL | Descripción |
|--------|-----|-------------|
| Home | `dgii.gov.do/ofv/home.aspx` | Página principal post-login |
| Saldo Consolidado | `dgii.gov.do/ofv/CCContribuyente/SaldoConsolidado.aspx` | Vista de cuenta corriente |
| Lista de declaraciones ITBIS | `dgii.gov.do/ofv/CCContribuyente/SaldoImpuesto.aspx?impu=...` | Tabla con todos los períodos |
| Documento IT1 | `dgii.gov.do/ofv/Documentos/admDocumentos.aspx?modo=...&numdoc=...` | Formulario con casillas CAS |

**Nota**: Los parámetros de URL (`modo`, `numdoc`, `impu`) están encriptados en Base64.

---

## Flujo del Usuario

1. Usuario navega a DGII > Consultas > Cuenta Corriente
2. Selecciona impuesto ITB (ITBIS) en SaldoConsolidado.aspx
3. Ve lista de declaraciones en SaldoImpuesto.aspx
4. Hace clic en número de documento de la declaración deseada
5. Se abre admDocumentos.aspx con el formulario IT1
6. Usuario abre popup de la extensión
7. Extensión detecta formulario IT1 y muestra "Formulario IT1 detectado"
8. Usuario hace clic en "Extraer"
9. Extensión extrae todos los valores de casillas CAS
10. Usuario revisa vista previa de datos
11. Usuario hace clic en "Descargar JSON"
12. Se descarga archivo JSON con los datos extraídos

---

## Estructura de Datos Extraíbles

### En admDocumentos.aspx (Formulario IT1)

**Selectores CSS confirmados**:
- `input[id^="cas"]` - 93 inputs con valores numéricos
- `select[id^="cas"]` - 2 selects adicionales

**Total de campos**: 95 casillas (93 inputs + 2 selects)

**Formato de IDs de casillas**: `cas001`, `cas002`, `cas016`, `cas1003`, etc.

### Código de Extracción Validado

```javascript
function extractITBISFormData() {
    const result = {};

    // Extraer todos los inputs CAS
    document.querySelectorAll('input[id^="cas"]').forEach(input => {
        result[input.id] = input.value;
    });

    // Extraer los selects CAS
    document.querySelectorAll('select[id^="cas"]').forEach(select => {
        result[select.id] = select.value;
    });

    return result;
}
```

### Metadatos a Extraer

Además de las casillas CAS, se deben extraer del header del documento:
- **RNC**: Registro Nacional del Contribuyente
- **Razón Social**: Nombre de la empresa/persona
- **Período**: Mes/Año de la declaración (formato YYYYMM)
- **Tipo de declaración**: Normal, Rectificativa, etc.

---

## Formato de Salida JSON

```json
{
  "metadata": {
    "rnc": "123456789",
    "razonSocial": "EMPRESA EJEMPLO SRL",
    "periodo": "202501",
    "tipoDeclaracion": "Normal",
    "fechaExtraccion": "2025-01-27T12:00:00.000Z",
    "version": "1.0.0"
  },
  "casillas": {
    "cas001": "1500000.00",
    "cas002": "270000.00",
    "cas016": "0.00",
    ...
  }
}
```

**Nombre de archivo**: `IT1_{RNC}_{Periodo}_{fecha}.json`
- Ejemplo: `IT1_123456789_202501_20250127.json`

---

## Arquitectura de la Extensión

```
DGII Extractor/
├── manifest.json                    # Configuración de la extensión (Manifest V3)
├── content/
│   └── extractor.js                 # Script de contenido - extracción de datos
├── popup/
│   ├── popup.html                   # Interfaz del popup
│   └── popup.js                     # Lógica del popup
├── schemas/
│   └── IT1.json                     # Schema JSON para validación
├── utils/
│   └── export.js                    # Utilidades de exportación (opcional)
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── PRD_Extension_DGII_Extractor.md  # Este documento
└── CLAUDE.md                        # Documentación técnica para desarrollo
```

---

## User Stories - Fase 1

### US-001: Detectar página de formulario IT1

**Como** usuario de la extensión
**Quiero** que la extensión detecte automáticamente cuando estoy viendo un formulario IT1
**Para** saber cuándo puedo extraer datos

**Criterios de Aceptación**:
- [ ] Trigger: URL contiene `admDocumentos.aspx`
- [ ] Verificar que existen elementos `input[id^="cas"]` en la página
- [ ] Mostrar indicador visual en el popup cuando se detecta IT1
- [ ] Mostrar mensaje apropiado si no es un formulario IT1

**Archivo**: `content/extractor.js`

---

### US-002: Extraer valores de casillas CAS

**Como** usuario de la extensión
**Quiero** extraer todos los valores de las casillas del formulario IT1
**Para** tener los datos en formato estructurado

**Criterios de Aceptación**:
- [ ] Extraer todos los `input[id^="cas"]` (93 campos)
- [ ] Extraer todos los `select[id^="cas"]` (2 campos)
- [ ] Generar objeto JSON con pares id:valor
- [ ] Manejar valores vacíos (registrar como cadena vacía o "0")

**Archivo**: `content/extractor.js`

---

### US-003: Extraer metadatos del documento

**Como** usuario de la extensión
**Quiero** que se extraigan los metadatos del documento (RNC, Razón Social, Período)
**Para** identificar a qué declaración corresponden los datos

**Criterios de Aceptación**:
- [ ] Extraer RNC del header del documento
- [ ] Extraer Razón Social del header
- [ ] Extraer Período de la declaración
- [ ] Extraer Tipo de declaración (Normal/Rectificativa)
- [ ] Incluir timestamp de extracción

**Archivo**: `content/extractor.js`

---

### US-004: Interfaz de usuario del popup

**Como** usuario de la extensión
**Quiero** una interfaz clara para controlar la extracción
**Para** poder extraer y descargar datos fácilmente

**Criterios de Aceptación**:
- [ ] Mostrar estado de conexión/detección a DGII
- [ ] Mostrar "Formulario IT1 detectado" cuando está en admDocumentos.aspx con casillas CAS
- [ ] Botón "Extraer" habilitado solo cuando se detecta IT1
- [ ] Vista previa de datos extraídos (resumen de casillas)
- [ ] Botón "Descargar JSON" habilitado después de extraer
- [ ] Mensajes de error claros para casos de fallo

**Archivos**: `popup/popup.html`, `popup/popup.js`

---

### US-005: Exportar datos a JSON

**Como** usuario de la extensión
**Quiero** descargar los datos extraídos en formato JSON
**Para** procesarlos en otras aplicaciones

**Criterios de Aceptación**:
- [ ] Generar JSON conforme al schema `schemas/IT1.json`
- [ ] Nombre de archivo: `IT1_{RNC}_{Periodo}_{fecha}.json`
- [ ] Descarga automática al hacer clic en "Descargar JSON"
- [ ] JSON válido y bien formateado (indentado)

**Archivo**: `popup/popup.js` o `utils/export.js`

---

## Manejo de Errores

### Casos de Error a Manejar

| Error | Detección | Mensaje al Usuario |
|-------|-----------|-------------------|
| Usuario no autenticado | URL redirige a login | "Por favor inicie sesión en DGII" |
| Sesión expirada | Página de login detectada | "La sesión ha expirado. Por favor inicie sesión nuevamente" |
| No es formulario IT1 | No hay elementos `input[id^="cas"]` | "Esta página no contiene un formulario IT1" |
| Casillas vacías | Todos los valores son 0 o "" | Permitir extracción con advertencia |
| Error de red | Fallo en comunicación | "Error de conexión. Intente nuevamente" |

---

## Permisos Requeridos (manifest.json)

```json
{
  "manifest_version": 3,
  "permissions": [
    "activeTab",
    "scripting",
    "storage"
  ],
  "host_permissions": [
    "https://dgii.gov.do/*"
  ]
}
```

---

## Plan de Verificación

### Pruebas End-to-End

1. Cargar extensión en Chrome (`chrome://extensions/` > Modo desarrollador > Cargar descomprimida)
2. Navegar a DGII > Login > Cuenta Corriente > ITB
3. Seleccionar un documento IT1 de la lista (clic en número de documento)
4. Esperar carga completa de admDocumentos.aspx
5. Abrir popup de la extensión
6. Verificar que muestra "Formulario IT1 detectado"
7. Clic en "Extraer"
8. Verificar datos extraídos en vista previa (debe mostrar 95 casillas)
9. Clic en "Descargar JSON"
10. Verificar archivo JSON descargado:
    - Nombre correcto: `IT1_{RNC}_{Periodo}_{fecha}.json`
    - JSON válido
    - Contiene metadatos y casillas

### Verificación de Selectores (Consola del navegador)

```javascript
// Verificar cantidad de inputs CAS
document.querySelectorAll('input[id^="cas"]').length  // Debe ser 93

// Verificar cantidad de selects CAS
document.querySelectorAll('select[id^="cas"]').length  // Debe ser 2

// Probar extracción
function extractTest() {
    const result = {};
    document.querySelectorAll('input[id^="cas"]').forEach(i => result[i.id] = i.value);
    document.querySelectorAll('select[id^="cas"]').forEach(s => result[s.id] = s.value);
    return result;
}
console.log(extractTest());
```

---

## Limitaciones Conocidas

1. **Solo consulta**: Solo funciona desde la vista de consulta (admDocumentos.aspx), no desde Declaración Interactiva
2. **Un documento a la vez**: Se extrae un formulario IT1 por operación
3. **Sesión activa requerida**: El usuario debe estar autenticado en la Oficina Virtual
4. **Solo IT1 (ITBIS)**: Esta versión solo soporta formularios IT1

---

## Fases Futuras (Out of Scope)

- Extracción masiva de múltiples períodos
- Soporte para otros formularios (IR-1, IR-2, etc.)
- Exportación a Excel/CSV
- Integración con APIs externas
- Comparación entre períodos

---

## Estado: LISTO PARA IMPLEMENTACIÓN

Este PRD contiene toda la información necesaria para implementar la Fase 1 de DGII Extractor.
