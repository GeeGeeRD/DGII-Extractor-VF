/**
 * Interceptor para DGII - Convierte popups a tabs normales
 * DEBE ejecutarse en document_start para sobrescribir window.open antes de que cargue la página
 */

(function() {
    'use strict';

    // Solo ejecutar en la página de lista de documentos
    if (!window.location.pathname.includes('ListaDocumentos.aspx')) {
        return;
    }

    console.log('[DGII Extractor] Interceptor de popups activado');

    // Guardar referencia al window.open original
    const originalWindowOpen = window.open.bind(window);

    // Sobrescribir window.open
    window.open = function(url, target, features) {
        // Detectar si es un popup de declaración DGII (tiene features específicas)
        const isDeclarationPopup = features &&
            features.includes('width=720') &&
            features.includes('height=600');

        if (isDeclarationPopup) {
            console.log('[DGII Extractor] Interceptando popup de declaración');
            console.log('[DGII Extractor] URL:', url);

            // Construir URL absoluta si es relativa
            const absoluteURL = new URL(url, window.location.origin).href;

            // CLAVE: Abrir SIN features para que sea una tab normal
            const newWindow = originalWindowOpen(absoluteURL, '_blank');

            if (newWindow) {
                // Notificar a la extensión que se abrió una nueva declaración
                window.postMessage({
                    type: 'DGII_DECLARATION_OPENED',
                    url: absoluteURL
                }, '*');
            }

            return newWindow;
        }

        // Para cualquier otro popup, usar el comportamiento original
        return originalWindowOpen(url, target, features);
    };

    console.log('[DGII Extractor] window.open interceptado exitosamente');
})();
