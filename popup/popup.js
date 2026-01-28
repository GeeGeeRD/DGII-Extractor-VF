/**
 * DGII Extractor v2.0 - Popup Script
 * Maneja la interfaz de usuario para:
 * - Modo Formulario: Extracción individual (v1.0)
 * - Modo Lista: Selección de meses y extracción batch (v2.0)
 */

(function() {
    'use strict';

    // ============================================
    // ESTADO DE LA APLICACIÓN
    // ============================================

    let state = {
        mode: 'unknown', // 'form', 'list', 'unknown'
        currentTabId: null,
        // Modo Formulario
        extractedData: null,
        // Modo Lista
        declarations: [],
        selectedDeclarations: [],
        batchResults: null,
        batchInProgress: false
    };

    // ============================================
    // ELEMENTOS DEL DOM
    // ============================================

    const elements = {
        // Comunes
        status: document.getElementById('status'),
        message: document.getElementById('message'),
        preview: document.getElementById('preview'),
        previewContent: document.getElementById('previewContent'),
        // Modo Formulario
        stats: document.getElementById('stats'),
        inputCount: document.getElementById('inputCount'),
        selectCount: document.getElementById('selectCount'),
        totalCount: document.getElementById('totalCount'),
        extractBtn: document.getElementById('extractBtn'),
        downloadBtn: document.getElementById('downloadBtn'),
        // Modo Lista
        monthSelector: document.getElementById('monthSelector'),
        monthList: document.getElementById('monthList'),
        selectionCount: document.getElementById('selectionCount'),
        selectAll: document.getElementById('selectAll'),
        invertSelection: document.getElementById('invertSelection'),
        extractBatchBtn: document.getElementById('extractBatchBtn'),
        cancelBatchBtn: document.getElementById('cancelBatchBtn'),
        downloadBatchBtn: document.getElementById('downloadBatchBtn'),
        // Progreso
        progressContainer: document.getElementById('progressContainer'),
        progressBar: document.getElementById('progressBar'),
        progressText: document.getElementById('progressText')
    };

    // ============================================
    // UTILIDADES
    // ============================================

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
     * Formatea un período YYYYMM a texto legible
     */
    function formatPeriodo(periodo) {
        if (!periodo || periodo.length !== 6) return periodo;

        const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
                      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

        const year = periodo.substring(0, 4);
        const month = parseInt(periodo.substring(4, 6), 10);

        if (month >= 1 && month <= 12) {
            return `${meses[month - 1]} ${year}`;
        }
        return periodo;
    }

    /**
     * Cambia el modo de la UI
     */
    function setMode(mode) {
        state.mode = mode;
        document.body.className = mode === 'form' ? 'form-mode' :
                                  mode === 'list' ? 'list-mode' : '';
    }

    // ============================================
    // DETECCIÓN DE PÁGINA
    // ============================================

    /**
     * Verifica el estado de la página actual
     */
    async function checkPageStatus() {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

            if (!tab) {
                elements.status.textContent = 'Error: No hay pestaña activa';
                elements.status.className = 'status-value not-detected';
                return;
            }

            state.currentTabId = tab.id;

            // Verificar si es una página de DGII
            if (!tab.url || !tab.url.includes('dgii.gov.do')) {
                elements.status.textContent = 'No estás en DGII';
                elements.status.className = 'status-value not-detected';
                showMessage('Navega a la Oficina Virtual de DGII', 'info');
                return;
            }

            // Enviar mensaje al content script
            chrome.tabs.sendMessage(state.currentTabId, { action: 'getPageStatus' }, (response) => {
                if (chrome.runtime.lastError) {
                    elements.status.textContent = 'Content script no cargado';
                    elements.status.className = 'status-value not-detected';
                    showMessage('Recarga la página e intenta de nuevo', 'error');
                    return;
                }

                if (response) {
                    handlePageStatus(response);
                }
            });

        } catch (error) {
            elements.status.textContent = 'Error de conexión';
            elements.status.className = 'status-value not-detected';
        }
    }

    /**
     * Maneja la respuesta del estado de página
     */
    function handlePageStatus(status) {
        if (status.pageType === 'form' || status.isIT1Page) {
            // Modo Formulario (v1.0)
            setMode('form');
            elements.status.textContent = 'Formulario IT1 detectado';
            elements.status.className = 'status-value detected';
            elements.extractBtn.disabled = false;

            // Mostrar estadísticas
            elements.stats.style.display = 'flex';
            elements.inputCount.textContent = status.inputCount || 0;
            elements.selectCount.textContent = status.selectCount || 0;
            elements.totalCount.textContent = status.totalFields || 0;

        } else if (status.pageType === 'list' || status.isListPage) {
            // Modo Lista (v2.0)
            setMode('list');
            elements.status.textContent = 'Lista de declaraciones detectada';
            elements.status.className = 'status-value list-detected';

            // Cargar lista de declaraciones
            loadDeclarationsList();

        } else if (status.pageType === 'ofv') {
            // Página genérica de Oficina Virtual
            setMode('unknown');
            elements.status.textContent = 'Oficina Virtual DGII';
            elements.status.className = 'status-value';
            showMessage('Navega a un formulario IT1 o a la lista de declaraciones', 'info');

        } else {
            // Página no reconocida
            setMode('unknown');
            elements.status.textContent = 'Página no reconocida';
            elements.status.className = 'status-value not-detected';
            showMessage('Navega a un formulario IT1 o a la lista de declaraciones', 'info');
        }
    }

    // ============================================
    // MODO LISTA - SELECTOR DE MESES
    // ============================================

    /**
     * Carga la lista de declaraciones desde el content script
     */
    function loadDeclarationsList() {
        chrome.tabs.sendMessage(state.currentTabId, { action: 'extractDeclarationsList' }, (response) => {
            if (chrome.runtime.lastError) {
                showMessage('Error al cargar lista de declaraciones', 'error');
                return;
            }

            if (response && response.success) {
                state.declarations = response.declarations;
                renderMonthList();
                showMessage(`${response.total} declaraciones encontradas`, 'success');
            } else {
                showMessage(response?.error || 'No se encontraron declaraciones', 'error');
                // Mostrar información de debug
                if (response?.selectors_tried) {
                    console.log('Selectores probados:', response.selectors_tried);
                }
            }
        });
    }

    /**
     * Renderiza la lista de meses en el popup
     */
    function renderMonthList() {
        elements.monthList.innerHTML = '';

        if (state.declarations.length === 0) {
            elements.monthList.innerHTML = '<div style="padding: 20px; text-align: center; color: #999;">No hay declaraciones disponibles</div>';
            return;
        }

        state.declarations.forEach((decl, index) => {
            const item = document.createElement('div');
            item.className = 'month-item';
            item.dataset.index = index;

            const isSelected = state.selectedDeclarations.includes(index);
            if (isSelected) {
                item.classList.add('selected');
            }

            const tipoClass = decl.tipo === 'Rectificativa' ? 'rectificativa' : '';

            item.innerHTML = `
                <input type="checkbox" ${isSelected ? 'checked' : ''}>
                <div class="month-info">
                    <div class="month-periodo">${formatPeriodo(decl.periodo) || decl.periodo || 'Sin período'}</div>
                    <div class="month-tipo ${tipoClass}">${decl.tipo || 'Normal'}${decl.estado ? ' - ' + decl.estado : ''}</div>
                </div>
            `;

            item.addEventListener('click', (e) => {
                if (e.target.type !== 'checkbox') {
                    const checkbox = item.querySelector('input[type="checkbox"]');
                    checkbox.checked = !checkbox.checked;
                }
                toggleDeclarationSelection(index);
            });

            elements.monthList.appendChild(item);
        });

        updateSelectionCount();
    }

    /**
     * Alterna la selección de una declaración
     */
    function toggleDeclarationSelection(index) {
        const idx = state.selectedDeclarations.indexOf(index);
        if (idx > -1) {
            state.selectedDeclarations.splice(idx, 1);
        } else {
            state.selectedDeclarations.push(index);
        }

        // Actualizar clase visual
        const item = elements.monthList.querySelector(`[data-index="${index}"]`);
        if (item) {
            item.classList.toggle('selected', state.selectedDeclarations.includes(index));
        }

        updateSelectionCount();
    }

    /**
     * Actualiza el contador de selección
     */
    function updateSelectionCount() {
        const selected = state.selectedDeclarations.length;
        const total = state.declarations.length;
        elements.selectionCount.textContent = `${selected} de ${total} seleccionados`;

        // Habilitar/deshabilitar botón de extracción
        elements.extractBatchBtn.disabled = selected === 0 || state.batchInProgress;

        // Actualizar checkbox "Seleccionar todos"
        elements.selectAll.checked = selected === total && total > 0;
    }

    /**
     * Maneja "Seleccionar todos"
     */
    function handleSelectAll() {
        if (elements.selectAll.checked) {
            state.selectedDeclarations = state.declarations.map((_, i) => i);
        } else {
            state.selectedDeclarations = [];
        }
        renderMonthList();
    }

    /**
     * Maneja "Invertir selección"
     */
    function handleInvertSelection() {
        const newSelection = [];
        state.declarations.forEach((_, index) => {
            if (!state.selectedDeclarations.includes(index)) {
                newSelection.push(index);
            }
        });
        state.selectedDeclarations = newSelection;
        elements.invertSelection.checked = false;
        renderMonthList();
    }

    // ============================================
    // EXTRACCIÓN BATCH
    // ============================================

    /**
     * Inicia la extracción batch de las declaraciones seleccionadas
     */
    async function startBatchExtraction() {
        if (state.selectedDeclarations.length === 0) {
            showMessage('Selecciona al menos una declaración', 'error');
            return;
        }

        state.batchInProgress = true;
        state.batchResults = null;

        // Preparar lista de declaraciones a extraer
        const toExtract = state.selectedDeclarations.map(i => state.declarations[i]);

        // Actualizar UI
        elements.extractBatchBtn.disabled = true;
        elements.extractBatchBtn.textContent = 'Extrayendo...';
        elements.cancelBatchBtn.style.display = 'block';
        elements.progressContainer.classList.add('visible');

        updateProgress(0, toExtract.length, 'Iniciando extracción...');

        // Enviar al background script con el listTabId para automatización
        chrome.runtime.sendMessage({
            action: 'startBatchExtraction',
            declarations: toExtract,
            listTabId: state.currentTabId
        }, (response) => {
            if (chrome.runtime.lastError) {
                showMessage('Error al iniciar extracción: ' + chrome.runtime.lastError.message, 'error');
                resetBatchUI();
                return;
            }

            if (!response.success) {
                showMessage(response.error || 'Error al iniciar extracción', 'error');
                resetBatchUI();
                return;
            }

            showMessage('Extracción iniciada...', 'info');
            // El progreso se actualiza via mensajes del background
            pollBatchStatus();
        });
    }

    /**
     * Consulta el estado del batch periódicamente
     */
    function pollBatchStatus() {
        if (!state.batchInProgress) return;

        chrome.runtime.sendMessage({ action: 'getBatchStatus' }, (response) => {
            if (chrome.runtime.lastError) {
                console.error('Error polling batch status:', chrome.runtime.lastError);
                return;
            }

            if (response) {
                updateProgress(response.currentIndex + 1, response.total,
                    `Procesando ${response.currentIndex + 1} de ${response.total}...`);

                if (!response.isRunning) {
                    // Extracción completada
                    onBatchComplete();
                } else {
                    // Continuar polling
                    setTimeout(pollBatchStatus, 1000);
                }
            }
        });
    }

    /**
     * Actualiza la barra de progreso
     */
    function updateProgress(current, total, text) {
        const percent = total > 0 ? Math.round((current / total) * 100) : 0;
        elements.progressBar.style.width = `${percent}%`;
        elements.progressText.textContent = text || `${current} de ${total}`;
    }

    /**
     * Maneja la finalización del batch
     */
    function onBatchComplete() {
        state.batchInProgress = false;

        chrome.runtime.sendMessage({ action: 'getBatchResults' }, (response) => {
            if (response) {
                state.batchResults = response;

                const results = response.results.length;
                const errors = response.errors.length;

                // Actualizar barra de progreso
                elements.progressBar.style.width = '100%';
                if (errors === 0) {
                    elements.progressBar.className = 'progress-bar success';
                    showMessage(`Extracción completada: ${results} declaraciones`, 'success');
                } else if (results > 0) {
                    elements.progressBar.className = 'progress-bar warning';
                    showMessage(`Extracción parcial: ${results} exitosos, ${errors} fallidos`, 'info');
                } else {
                    elements.progressBar.className = 'progress-bar error';
                    showMessage('Extracción fallida: todos los períodos fallaron', 'error');
                }

                elements.progressText.textContent = `Completado: ${results} exitosos, ${errors} errores`;

                // Habilitar descarga si hay resultados
                elements.downloadBatchBtn.disabled = results === 0;

                // Mostrar preview de resultados
                showBatchPreview(response);
            }

            resetBatchUI(false);
        });
    }

    /**
     * Cancela la extracción batch
     */
    function cancelBatchExtraction() {
        chrome.runtime.sendMessage({ action: 'cancelBatchExtraction' }, (response) => {
            if (response && response.success) {
                showMessage('Extracción cancelada', 'info');
            }
            state.batchInProgress = false;
            resetBatchUI();
        });
    }

    /**
     * Resetea la UI del batch
     */
    function resetBatchUI(hideProgress = true) {
        state.batchInProgress = false;
        elements.extractBatchBtn.disabled = state.selectedDeclarations.length === 0;
        elements.extractBatchBtn.textContent = 'Extraer Seleccionados';
        elements.cancelBatchBtn.style.display = 'none';

        if (hideProgress) {
            elements.progressContainer.classList.remove('visible');
            elements.progressBar.className = 'progress-bar';
            elements.progressBar.style.width = '0%';
        }
    }

    /**
     * Muestra preview de resultados batch
     */
    function showBatchPreview(results) {
        elements.preview.classList.add('visible');

        const preview = {
            'Total procesados': results.results.length + results.errors.length,
            'Exitosos': results.results.length,
            'Fallidos': results.errors.length
        };

        if (results.results.length > 0) {
            const first = results.results[0];
            preview['Primer período'] = formatPeriodo(first.periodo);
            if (first.data && first.data.metadata) {
                preview['RNC'] = first.data.metadata.rnc || '(no detectado)';
            }
        }

        if (results.errors.length > 0) {
            preview['Primer error'] = results.errors[0].error;
        }

        elements.previewContent.textContent = JSON.stringify(preview, null, 2);
    }

    // ============================================
    // DESCARGA BATCH
    // ============================================

    /**
     * Descarga los resultados del batch como JSON consolidado
     */
    function downloadBatchResults() {
        if (!state.batchResults || state.batchResults.results.length === 0) {
            showMessage('No hay resultados para descargar', 'error');
            return;
        }

        try {
            // Construir JSON consolidado
            const firstResult = state.batchResults.results[0];
            const rnc = firstResult?.data?.metadata?.rnc || 'UNKNOWN';

            const periodos = state.batchResults.results.map(r => r.periodo).sort();
            const desde = periodos[0] || '';
            const hasta = periodos[periodos.length - 1] || '';

            const batchData = {
                batchMetadata: {
                    rnc: rnc,
                    razonSocial: firstResult?.data?.metadata?.razonSocial || '',
                    fechaExtraccion: new Date().toISOString(),
                    periodoDesde: desde,
                    periodoHasta: hasta,
                    totalPeriodos: state.batchResults.results.length,
                    exitosos: state.batchResults.results.length,
                    fallidos: state.batchResults.errors.length,
                    version: '2.0.0'
                },
                declaraciones: state.batchResults.results.map(r => ({
                    periodo: r.periodo,
                    tipo: r.tipo,
                    ...r.data
                })),
                errores: state.batchResults.errors
            };

            const filename = `IT1_${rnc}_${desde}_${hasta}_BATCH.json`;
            const jsonStr = JSON.stringify(batchData, null, 2);
            const blob = new Blob([jsonStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);

            chrome.downloads.download({
                url: url,
                filename: filename,
                saveAs: false
            }, (downloadId) => {
                if (chrome.runtime.lastError) {
                    showMessage('Error al descargar: ' + chrome.runtime.lastError.message, 'error');
                    fallbackDownload(url, filename);
                } else {
                    showMessage(`Descargado: ${filename}`, 'success');
                }
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            });

        } catch (error) {
            showMessage('Error al preparar descarga: ' + error.message, 'error');
        }
    }

    // ============================================
    // MODO FORMULARIO (v1.0)
    // ============================================

    /**
     * Extrae los datos del formulario individual
     */
    function extractFormData() {
        if (!state.currentTabId) {
            showMessage('No hay pestaña activa', 'error');
            return;
        }

        elements.extractBtn.disabled = true;
        elements.extractBtn.textContent = 'Extrayendo...';

        chrome.tabs.sendMessage(state.currentTabId, { action: 'extractIT1Data' }, (response) => {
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

            state.extractedData = response.data;
            showFormPreview(response.data);
            elements.downloadBtn.disabled = false;
            showMessage(`Extraídos ${response.stats.totalFields} campos correctamente`, 'success');
        });
    }

    /**
     * Muestra preview de datos del formulario
     */
    function showFormPreview(data) {
        elements.preview.classList.add('visible');

        const preview = {
            RNC: data.metadata.rnc || '(no detectado)',
            'Razón Social': data.metadata.razonSocial || '(no detectado)',
            'Período': formatPeriodo(data.metadata.periodo) || '(no detectado)',
            'Tipo': data.metadata.tipoDeclaracion || '(no detectado)',
            'Total Casillas': Object.keys(data.casillas).length
        };

        const casillasArr = Object.entries(data.casillas);
        if (casillasArr.length > 0) {
            preview['Ejemplo'] = `${casillasArr[0][0]}: ${casillasArr[0][1] || '0'}`;
        }

        elements.previewContent.textContent = JSON.stringify(preview, null, 2);
    }

    /**
     * Descarga los datos del formulario como JSON
     */
    function downloadFormJSON() {
        if (!state.extractedData) {
            showMessage('No hay datos para descargar', 'error');
            return;
        }

        if (!state.extractedData.metadata.rnc || !state.extractedData.metadata.periodo) {
            showMessage('Advertencia: Metadatos incompletos', 'error');
        }

        try {
            const rnc = (state.extractedData.metadata.rnc || 'UNKNOWN').replace(/-/g, '');
            const periodo = state.extractedData.metadata.periodo || 'UNKNOWN';
            const filename = `IT1_${rnc}_${periodo}.json`;

            const jsonStr = JSON.stringify(state.extractedData, null, 2);
            const blob = new Blob([jsonStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);

            chrome.downloads.download({
                url: url,
                filename: filename,
                saveAs: false
            }, (downloadId) => {
                if (chrome.runtime.lastError) {
                    showMessage('Error al descargar: ' + chrome.runtime.lastError.message, 'error');
                    fallbackDownload(url, filename);
                } else {
                    showMessage(`Descargado: ${filename}`, 'success');
                }
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            });

        } catch (error) {
            showMessage('Error al preparar descarga: ' + error.message, 'error');
        }
    }

    /**
     * Método de descarga alternativo
     */
    function fallbackDownload(url, filename) {
        try {
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            showMessage(`Descargado (fallback): ${filename}`, 'success');
        } catch (error) {
            showMessage('Error en descarga alternativa: ' + error.message, 'error');
        }
    }

    // ============================================
    // LISTENERS DE MENSAJES
    // ============================================

    /**
     * Escucha mensajes del background script
     */
    chrome.runtime.onMessage.addListener((message) => {
        if (message.type === 'batchProgress') {
            updateProgress(message.current, message.total,
                `Procesando ${formatPeriodo(message.periodo)} (${message.current}/${message.total})`);
        } else if (message.type === 'batchComplete') {
            onBatchComplete();
        }
    });

    // ============================================
    // EVENT LISTENERS
    // ============================================

    // Modo Formulario
    elements.extractBtn.addEventListener('click', extractFormData);
    elements.downloadBtn.addEventListener('click', downloadFormJSON);

    // Modo Lista
    elements.selectAll.addEventListener('change', handleSelectAll);
    elements.invertSelection.addEventListener('change', handleInvertSelection);
    elements.extractBatchBtn.addEventListener('click', startBatchExtraction);
    elements.cancelBatchBtn.addEventListener('click', cancelBatchExtraction);
    elements.downloadBatchBtn.addEventListener('click', downloadBatchResults);

    // ============================================
    // INICIALIZACIÓN
    // ============================================

    document.addEventListener('DOMContentLoaded', checkPageStatus);
    checkPageStatus();

})();
