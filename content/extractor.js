/**
 * DGII Extractor v2.0 - Content Script
 * Detecta y extrae datos de:
 * - Formularios IT1 (ITBIS) desde admDocumentos.aspx
 * - Lista de declaraciones desde consulta/default.aspx o SaldoImpuesto.aspx
 */

(function() {
    'use strict';

    // ============================================
    // DETECCIÓN DE TIPO DE PÁGINA
    // ============================================

    /**
     * Verifica si la página actual es una lista de declaraciones IT1
     * @returns {boolean}
     */
    function isListPage() {
        const url = window.location.href;
        return url.includes('consulta/default.aspx') ||
               url.includes('SaldoImpuesto.aspx') ||
               url.includes('ListaDocumentos.aspx');
    }

    /**
     * Verifica si la página actual es un formulario IT1
     * @returns {boolean}
     */
    function isIT1Page() {
        const url = window.location.href;
        if (!url.includes('admDocumentos.aspx')) {
            return false;
        }

        const casInputs = document.querySelectorAll('input[id^="cas"]');
        return casInputs.length > 0;
    }

    /**
     * Verifica si la página actual es parte de la Oficina Virtual DGII
     * @returns {boolean}
     */
    function isOFVPage() {
        return window.location.href.includes('dgii.gov.do/ofv') ||
               window.location.href.includes('dgii.gov.do/app');
    }

    /**
     * Obtiene el tipo de página actual
     * @returns {string} 'list', 'form', 'ofv', o 'unknown'
     */
    function getPageType() {
        if (isListPage()) return 'list';
        if (isIT1Page()) return 'form';
        if (isOFVPage()) return 'ofv';
        return 'unknown';
    }

    // ============================================
    // EXTRACCIÓN DE LISTA DE DECLARACIONES
    // ============================================

    /**
     * Extrae la lista de declaraciones disponibles en la página
     * @returns {Object} Lista de declaraciones con metadatos
     */
    function extractDeclarationsList() {
        const declarations = [];

        // Selector específico para la tabla de DGII
        const table = document.querySelector('#ctl00_ContentPlaceHolder1_dgDeclaraciones') ||
                      document.querySelector('table.mGrid');

        if (!table) {
            return {
                success: false,
                declarations: [],
                error: 'No se encontró tabla de declaraciones',
                tableFound: false
            };
        }

        // Obtener filas de datos (saltar paginación en fila 0 y header en fila 1)
        const rows = table.querySelectorAll('tr');

        for (let i = 2; i < rows.length; i++) {
            const row = rows[i];
            const cells = row.querySelectorAll('td');
            if (cells.length < 5) continue;

            // Extraer enlace "Ver" (columna 1)
            const verLink = cells[1]?.querySelector('a');
            const href = verLink?.getAttribute('href') || '';

            // Extraer 4 parámetros: mostrarDeclaracion('p1','p2','p3','p4')
            // y construir URL directamente
            let url = '';
            const match = href.match(/mostrarDeclaracion\('([^']+)','([^']+)','([^']+)','([^']+)'\)/);
            if (match) {
                const [_, modo, normal, numdoc, prin] = match;
                url = `https://dgii.gov.do/ofv/Documentos/admDocumentos.aspx?modo=${encodeURIComponent(modo)}&normal=${encodeURIComponent(normal)}&numdoc=${encodeURIComponent(numdoc)}&prin=${encodeURIComponent(prin)}`;
            }

            // El período está en columna 3
            const periodo = cells[3]?.textContent.trim() || '';

            // Determinar si es rectificativa basado en columna 6
            const rectDGII = cells[6]?.textContent.trim() || '';
            const tipo = rectDGII ? 'Rectificativa' : 'Normal';

            declarations.push({
                periodo: periodo,
                numeroDocumento: cells[2]?.textContent.trim() || '',
                tipo: tipo,
                fechaPresentacion: cells[4]?.textContent.trim() || '',
                djSustituida: cells[5]?.textContent.trim() || '',
                url: url,
                rowIndex: i
            });
        }

        return {
            success: declarations.length > 0,
            declarations,
            total: declarations.length,
            tableFound: true,
            hasPagination: !!table.querySelector('a[href*="__doPostBack"]')
        };
    }

    /**
     * Extrae el período de las celdas de una fila
     */
    function extractPeriodo(cells) {
        // Buscar celda que contenga formato de período (ej: 202501, Enero 2025, 01/2025)
        for (const cell of cells) {
            const text = cell.textContent.trim();

            // Formato YYYYMM
            if (/^\d{6}$/.test(text)) {
                return text;
            }

            // Formato MM/YYYY o MM-YYYY
            const match = text.match(/(\d{2})[\/\-](\d{4})/);
            if (match) {
                return match[2] + match[1]; // Convertir a YYYYMM
            }

            // Buscar mes y año en texto
            const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
                          'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
            const textLower = text.toLowerCase();
            for (let m = 0; m < meses.length; m++) {
                if (textLower.includes(meses[m])) {
                    const yearMatch = text.match(/\d{4}/);
                    if (yearMatch) {
                        return yearMatch[0] + String(m + 1).padStart(2, '0');
                    }
                }
            }
        }
        return '';
    }

    /**
     * Extrae el número de documento
     */
    function extractNumeroDocumento(cells, link) {
        // Si hay enlace, buscar en la URL
        if (link && link.href) {
            const match = link.href.match(/numdoc=([^&]+)/i);
            if (match) {
                return decodeURIComponent(match[1]);
            }
        }

        // Buscar en el texto del enlace
        if (link) {
            const text = link.textContent.trim();
            if (text && /^\d+$/.test(text)) {
                return text;
            }
        }

        // Buscar en celdas
        for (const cell of cells) {
            const text = cell.textContent.trim();
            if (/^\d{10,}$/.test(text)) { // Números largos probablemente son números de documento
                return text;
            }
        }

        return '';
    }

    /**
     * Extrae el tipo de declaración
     */
    function extractTipoDeclaracion(cells) {
        for (const cell of cells) {
            const text = cell.textContent.trim().toLowerCase();
            if (text.includes('rectificativa') || text.includes('rect')) {
                return 'Rectificativa';
            }
            if (text.includes('normal') || text.includes('original')) {
                return 'Normal';
            }
        }
        return 'Normal';
    }

    /**
     * Extrae el estado de la declaración
     */
    function extractEstado(cells) {
        const estados = ['presentada', 'pagada', 'pendiente', 'procesada', 'rechazada'];
        for (const cell of cells) {
            const text = cell.textContent.trim().toLowerCase();
            for (const estado of estados) {
                if (text.includes(estado)) {
                    return estado.charAt(0).toUpperCase() + estado.slice(1);
                }
            }
        }
        return '';
    }

    /**
     * Extrae la fecha de presentación
     */
    function extractFecha(cells) {
        for (const cell of cells) {
            const text = cell.textContent.trim();
            // Formato DD/MM/YYYY
            if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) {
                return text;
            }
        }
        return '';
    }

    // ============================================
    // EXTRACCIÓN DE FORMULARIO IT1 (v1.0)
    // ============================================

    /**
     * Extrae todos los valores de las casillas CAS del formulario
     * @returns {Object} Objeto con pares id:valor
     */
    function extractCasillasData() {
        const result = {};

        // Extraer todos los inputs CAS
        document.querySelectorAll('input[id^="cas"]').forEach(input => {
            result[input.id] = input.value || '';
        });

        // Extraer los selects CAS
        document.querySelectorAll('select[id^="cas"]').forEach(select => {
            result[select.id] = select.value || '';
        });

        return result;
    }

    /**
     * Obtiene el valor de un elemento por su ID
     * @param {string} id - ID del elemento
     * @returns {string} Valor del elemento o string vacío
     */
    function getElementValue(id) {
        const element = document.getElementById(id);
        if (!element) return '';
        return element.value || element.textContent || '';
    }

    /**
     * Extrae metadatos del documento desde los elementos específicos de la página
     * @returns {Object} Metadatos del documento
     */
    function extractMetadata() {
        const metadata = {
            rnc: '',
            razonSocial: '',
            periodo: '',
            tipoDeclaracion: '',
            fechaExtraccion: new Date().toISOString(),
            version: '2.0.0'
        };

        // Extraer RNC del elemento txtRncCed
        let rnc = getElementValue('txtRncCed');
        if (!rnc) {
            const rncElement = document.querySelector('[id*="RncCed"], [id*="rnc"], [name*="rnc"]');
            if (rncElement) {
                rnc = rncElement.value || rncElement.textContent || '';
            }
        }
        metadata.rnc = rnc.replace(/[^0-9]/g, '');

        // Extraer Razón Social del elemento txtRazSoc
        metadata.razonSocial = getElementValue('txtRazSoc').trim();
        if (!metadata.razonSocial) {
            const razElement = document.querySelector('[id*="RazSoc"], [id*="razon"]');
            if (razElement) {
                metadata.razonSocial = (razElement.value || razElement.textContent || '').trim();
            }
        }

        // Extraer Período del elemento txtPeriodo
        let periodo = getElementValue('txtPeriodo');
        if (!periodo) {
            const periodoElement = document.querySelector('[id*="Periodo"], [id*="periodo"]');
            if (periodoElement) {
                periodo = periodoElement.value || periodoElement.textContent || '';
            }
        }
        metadata.periodo = periodo.replace(/[-/]/g, '');

        // Extraer Tipo de Declaración del elemento txtTipDec
        let tipoDec = getElementValue('txtTipDec').trim();
        if (!tipoDec) {
            const tipoElement = document.querySelector('[id*="TipDec"], [id*="tipo"]');
            if (tipoElement) {
                tipoDec = (tipoElement.value || tipoElement.textContent || '').trim();
            }
        }
        if (tipoDec.toLowerCase().includes('rectificativa')) {
            metadata.tipoDeclaracion = 'Rectificativa';
        } else {
            metadata.tipoDeclaracion = 'Normal';
        }

        return metadata;
    }

    /**
     * Extrae todos los datos del formulario IT1
     * @returns {Object} Datos completos del formulario
     */
    function extractIT1Data() {
        if (!isIT1Page()) {
            return {
                success: false,
                error: 'Esta página no contiene un formulario IT1'
            };
        }

        const casillas = extractCasillasData();
        const metadata = extractMetadata();

        const inputCount = document.querySelectorAll('input[id^="cas"]').length;
        const selectCount = document.querySelectorAll('select[id^="cas"]').length;

        return {
            success: true,
            data: {
                metadata,
                casillas
            },
            stats: {
                inputCount,
                selectCount,
                totalFields: inputCount + selectCount
            }
        };
    }

    // ============================================
    // ESTADO DE PÁGINA
    // ============================================

    /**
     * Obtiene el estado completo de la página actual
     * @returns {Object} Estado de la página
     */
    function getPageStatus() {
        const url = window.location.href;
        const pageType = getPageType();

        const status = {
            pageType,
            url,
            isListPage: pageType === 'list',
            isIT1Page: pageType === 'form'
        };

        if (pageType === 'form') {
            const casInputs = document.querySelectorAll('input[id^="cas"]');
            const casSelects = document.querySelectorAll('select[id^="cas"]');
            status.inputCount = casInputs.length;
            status.selectCount = casSelects.length;
            status.totalFields = casInputs.length + casSelects.length;
        } else if (pageType === 'list') {
            const listData = extractDeclarationsList();
            status.declarationsCount = listData.total || 0;
            status.tableFound = listData.tableFound || false;
        }

        return status;
    }

    // ============================================
    // MESSAGE LISTENER
    // ============================================

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        switch (request.action) {
            case 'getPageStatus':
                sendResponse(getPageStatus());
                break;

            case 'getPageType':
                sendResponse({ pageType: getPageType() });
                break;

            case 'extractIT1Data':
                sendResponse(extractIT1Data());
                break;

            case 'extractDeclarationsList':
                sendResponse(extractDeclarationsList());
                break;

            case 'clickVerButton':
                // Abrir el documento de una fila específica
                // Nota: No usamos .click() porque CSP bloquea javascript: URLs
                // En su lugar, extraemos los parámetros y abrimos la URL directamente
                try {
                    const rowIndex = request.rowIndex;
                    const table = document.querySelector('#ctl00_ContentPlaceHolder1_dgDeclaraciones') ||
                                  document.querySelector('table.mGrid');

                    if (table && table.rows[rowIndex]) {
                        const verLink = table.rows[rowIndex].querySelector('a[href*="mostrarDeclaracion"]');
                        if (verLink) {
                            const href = verLink.getAttribute('href') || '';

                            // Extraer parámetros del javascript:mostrarDeclaracion('p1','p2','p3','p4')
                            const match = href.match(/mostrarDeclaracion\('([^']+)','([^']+)','([^']+)','([^']+)'\)/);

                            if (match) {
                                const [_, modo, normal, numdoc, prin] = match;
                                const url = `https://dgii.gov.do/ofv/Documentos/admDocumentos.aspx?modo=${encodeURIComponent(modo)}&normal=${encodeURIComponent(normal)}&numdoc=${encodeURIComponent(numdoc)}&prin=${encodeURIComponent(prin)}`;

                                // Abrir como tab normal (evita CSP blocking)
                                window.open(url, '_blank');
                                sendResponse({ success: true });
                            } else {
                                sendResponse({ success: false, error: 'No se pudo extraer URL del enlace' });
                            }
                        } else {
                            sendResponse({ success: false, error: 'No se encontró el enlace Ver en la fila' });
                        }
                    } else {
                        sendResponse({ success: false, error: 'No se encontró la tabla o la fila especificada' });
                    }
                } catch (error) {
                    sendResponse({ success: false, error: error.message });
                }
                break;

            case 'ping':
                sendResponse({ success: true, message: 'Content script active', version: '2.1.0' });
                break;

            default:
                sendResponse({ success: false, error: 'Unknown action' });
        }

        return true; // Mantener canal abierto para respuestas async
    });

})();
