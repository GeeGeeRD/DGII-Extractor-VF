/**
 * DGII Extractor - Content Script
 * Detecta y extrae datos de formularios IT1 (ITBIS) desde admDocumentos.aspx
 */

(function() {
    'use strict';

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
            version: '1.0.0'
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

    /**
     * Obtiene el estado de detección de la página
     * @returns {Object} Estado de la página
     */
    function getPageStatus() {
        const url = window.location.href;
        const isAdmDocumentos = url.includes('admDocumentos.aspx');
        const casInputs = document.querySelectorAll('input[id^="cas"]');
        const casSelects = document.querySelectorAll('select[id^="cas"]');

        return {
            isIT1Page: isAdmDocumentos && casInputs.length > 0,
            url: url,
            inputCount: casInputs.length,
            selectCount: casSelects.length,
            totalFields: casInputs.length + casSelects.length
        };
    }

    // Escuchar mensajes del popup
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        switch (request.action) {
            case 'getPageStatus':
                sendResponse(getPageStatus());
                break;

            case 'extractIT1Data':
                sendResponse(extractIT1Data());
                break;

            case 'ping':
                sendResponse({ success: true, message: 'Content script active' });
                break;

            default:
                sendResponse({ success: false, error: 'Unknown action' });
        }

        return true; // Mantener canal abierto para respuestas async
    });

})();
