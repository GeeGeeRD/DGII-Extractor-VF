/**
 * DGII Extractor - Popup Script
 * Maneja la interfaz de usuario y comunicación con el content script
 */

(function() {
    'use strict';

    // Estado de la aplicación
    let extractedData = null;
    let currentTabId = null;

    // Elementos del DOM
    const elements = {
        status: document.getElementById('status'),
        stats: document.getElementById('stats'),
        inputCount: document.getElementById('inputCount'),
        selectCount: document.getElementById('selectCount'),
        totalCount: document.getElementById('totalCount'),
        extractBtn: document.getElementById('extractBtn'),
        downloadBtn: document.getElementById('downloadBtn'),
        preview: document.getElementById('preview'),
        previewContent: document.getElementById('previewContent'),
        message: document.getElementById('message')
    };

    /**
     * Muestra un mensaje al usuario
     */
    function showMessage(text, type = 'info') {
        elements.message.textContent = text;
        elements.message.className = `message visible ${type}`;

        if (type !== 'error') {
            setTimeout(() => {
                elements.message.className = 'message';
            }, 5000);
        }
    }

    /**
     * Actualiza el estado de la UI
     */
    function updateStatus(status) {
        if (status.isIT1Page) {
            elements.status.textContent = 'Formulario IT1 detectado';
            elements.status.className = 'status-value detected';
            elements.extractBtn.disabled = false;

            // Mostrar estadísticas
            elements.stats.style.display = 'flex';
            elements.inputCount.textContent = status.inputCount;
            elements.selectCount.textContent = status.selectCount;
            elements.totalCount.textContent = status.totalFields;
        } else {
            elements.status.textContent = 'No es formulario IT1';
            elements.status.className = 'status-value not-detected';
            elements.extractBtn.disabled = true;
            elements.stats.style.display = 'none';

            showMessage('Navega a un documento IT1 en admDocumentos.aspx para extraer datos', 'info');
        }
    }

    /**
     * Obtiene el estado de la página actual
     */
    async function checkPageStatus() {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

            if (!tab) {
                elements.status.textContent = 'Error: No hay pestaña activa';
                elements.status.className = 'status-value not-detected';
                return;
            }

            currentTabId = tab.id;

            // Verificar si es una página de DGII
            if (!tab.url || !tab.url.includes('dgii.gov.do')) {
                elements.status.textContent = 'No estás en DGII';
                elements.status.className = 'status-value not-detected';
                showMessage('Navega a la Oficina Virtual de DGII', 'info');
                return;
            }

            // Enviar mensaje al content script
            chrome.tabs.sendMessage(currentTabId, { action: 'getPageStatus' }, (response) => {
                if (chrome.runtime.lastError) {
                    console.error('Error:', chrome.runtime.lastError);
                    elements.status.textContent = 'Content script no cargado';
                    elements.status.className = 'status-value not-detected';
                    showMessage('Recarga la página e intenta de nuevo', 'error');
                    return;
                }

                if (response) {
                    updateStatus(response);
                }
            });

        } catch (error) {
            console.error('Error checking page status:', error);
            elements.status.textContent = 'Error de conexión';
            elements.status.className = 'status-value not-detected';
        }
    }

    /**
     * Extrae los datos del formulario
     */
    async function extractData() {
        if (!currentTabId) {
            showMessage('No hay pestaña activa', 'error');
            return;
        }

        elements.extractBtn.disabled = true;
        elements.extractBtn.textContent = 'Extrayendo...';

        try {
            chrome.tabs.sendMessage(currentTabId, { action: 'extractIT1Data' }, (response) => {
                elements.extractBtn.disabled = false;
                elements.extractBtn.textContent = 'Extraer Datos';

                if (chrome.runtime.lastError) {
                    showMessage('Error de comunicación con la página', 'error');
                    return;
                }

                if (!response || !response.success) {
                    showMessage(response?.error || 'Error al extraer datos', 'error');
                    return;
                }

                // Guardar datos extraídos
                extractedData = response.data;

                // Mostrar vista previa
                showPreview(extractedData);

                // Habilitar botón de descarga
                elements.downloadBtn.disabled = false;

                showMessage(`Extraídos ${response.stats.totalFields} campos correctamente`, 'success');
            });

        } catch (error) {
            console.error('Error extracting data:', error);
            showMessage('Error inesperado al extraer', 'error');
            elements.extractBtn.disabled = false;
            elements.extractBtn.textContent = 'Extraer Datos';
        }
    }

    /**
     * Muestra vista previa de los datos extraídos
     */
    function showPreview(data) {
        elements.preview.classList.add('visible');

        // Crear resumen de la vista previa
        const preview = {
            RNC: data.metadata.rnc || '(no detectado)',
            'Razón Social': data.metadata.razonSocial || '(no detectado)',
            'Período': data.metadata.periodo || '(no detectado)',
            'Tipo': data.metadata.tipoDeclaracion || '(no detectado)',
            'Total Casillas': Object.keys(data.casillas).length
        };

        // Mostrar algunas casillas de ejemplo
        const casillasArr = Object.entries(data.casillas);
        if (casillasArr.length > 0) {
            preview['Ejemplo'] = `${casillasArr[0][0]}: ${casillasArr[0][1] || '0'}`;
        }

        elements.previewContent.textContent = JSON.stringify(preview, null, 2);
    }

    /**
     * Descarga los datos como JSON
     */
    function downloadJSON() {
        if (!extractedData) {
            showMessage('No hay datos para descargar', 'error');
            return;
        }

        // Generar nombre de archivo: IT1_RNC_PERIODO.json
        const rnc = (extractedData.metadata.rnc || 'UNKNOWN').replace(/-/g, '');
        const periodo = extractedData.metadata.periodo || 'UNKNOWN';
        const filename = `IT1_${rnc}_${periodo}.json`;

        // Crear blob y descargar
        const jsonStr = JSON.stringify(extractedData, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        showMessage(`Descargado: ${filename}`, 'success');
    }

    // Event listeners
    elements.extractBtn.addEventListener('click', extractData);
    elements.downloadBtn.addEventListener('click', downloadJSON);

    // Inicialización
    document.addEventListener('DOMContentLoaded', () => {
        checkPageStatus();
    });

    // También verificar inmediatamente
    checkPageStatus();
})();
