/** @odoo-module **/
import { Component, useState, onWillStart } from "@odoo/owl";
import { Dialog } from "@web/core/dialog/dialog";
import { useService } from "@web/core/utils/hooks"; 
import { PdfUploader } from "./Pdf_uploader";
import { ConfirmationDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { componente_detalle_racks } from "./componente_detalle_racks";
import { _t } from "@web/core/l10n/translation";

export class componente_terminos_condiciones extends Component {
    static template = "rastreo_paquetes.componente_terminos_condiciones_embed";
    static components = { Dialog, PdfUploader, componente_detalle_racks }; 

    setup() {
        this.notification = useService("notification");
        this.action = useService("action");
        this.orm = useService("orm");
        this.dialogService = useService("dialog");
        
        this.state = useState({
            pedidoId: 0,
            invoice: "",
            origen: "",
            destino: "",
            ETD_contrato: "",
            ETA_contrato: "",
            PDF: "",   
            PDFNombre: "", 
            documentoNombre: "", 
            terminos: [], // [{nombre: "", porcentaje: 0, cantidad: 0, fecha_compromiso: ""}]
            detalleCompra: [],
            totalProveedor: 0.0,
            nuevo: true,
            editado: false,
        });

        onWillStart(async () => {
            const d = this.props.objeto;
            if (d) {
                this.state.pedidoId = d.pedidoId || 0;
                this.state.documentoNombre = d.documentoNombre || "";
                this.state.totalProveedor = d.totalProveedor || 0.0;
                this.state.terminos = d.terminos
                    ? JSON.parse(JSON.stringify(d.terminos)).map((t) => ({
                        ...t,
                        fecha_compromiso: t.fecha_compromiso || "",
                    }))
                    : [];
                this.state.detalleCompra = d.detalleCompra
                    ? JSON.parse(JSON.stringify(d.detalleCompra))
                    : [];
                this.state.invoice = d.numeroContrato || "";
                this.state.origen = d.origen || "";
                this.state.destino = d.destino || "";
                this.state.ETD_contrato = d.ETD_contrato || "";
                this.state.ETA_contrato = d.ETA_contrato || "";
                if (d.pdfContratoProveedor) {
                    this.state.nuevo = false;
                    await this.obtenerPDF();
                } else {
                    this.state.nuevo = true;
                }
            } else {
                this.notification.add("Hubo un error desconocido", { type: "danger" });  
                this.props.close();  
            }
        });
    }
    
    get sumaPorcentajes() {
        return this.state.terminos.reduce((acc, t) => acc + (Number(t.porcentaje) || 0), 0);
    }

    recalcularMontos() {
        const total = Number(this.state.totalProveedor) || 0;
        for (let t of this.state.terminos) {
            const porc = Number(t.porcentaje) || 0;
            t.cantidad = parseFloat(((total * porc) / 100).toFixed(2));
        }
        this.state.editado = true;
    }

    recalcularTotalDesdeCompra() {
        if (this.state.detalleCompra.length > 0) {
            const suma = this.state.detalleCompra.reduce(
                (acc, r) => acc + (Number(r.costoTotal) || 0),
                0
            );
            this.state.totalProveedor = parseFloat(suma.toFixed(2));
        }
        this.recalcularMontos();
    }

    onPorcentajeChange(index) {
        const term = this.state.terminos[index];
        const total = Number(this.state.totalProveedor) || 0;
        const porc = Number(term.porcentaje) || 0;
        term.cantidad = parseFloat(((total * porc) / 100).toFixed(2));
        this.state.editado = true;
    }

    formatCurrency(value) {
        return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value || 0);
    }

    // --- Detalle de Compra (reutilizando componente_detalle_racks) ---
    onEditarDetalleCompra(r) {
        const esNuevo = !r;
        const fila = r
            ? { ...r }
            : {
                id: 0,
                numero: this.state.detalleCompra.length + 1,
                rackNombre: "",
                rackClave: "",
                productoId: 0,
                rackId: false,
                precioUnitario: 0,
                cantidadRacks: 1,
                costoTotal: 0,
                almacenaje: 0,
                almacenajeTotal: 0,
                colorId: false,
                colorHex: "#cccccc",
                colorClave: "",
            };
        fila.pedidoId = this.state.pedidoId;

        this.dialogService.add(componente_detalle_racks, {
            title: esNuevo ? _t("Agregar Rack a Compra") : _t("Editar Rack de Compra"),
            objeto: fila,
            confirm: (rEditado) => {
                if (esNuevo) {
                    rEditado.numero = this.state.detalleCompra.length + 1;
                    this.state.detalleCompra.push(rEditado);
                } else {
                    const idx = this.state.detalleCompra.findIndex(
                        (item) => item.numero === rEditado.numero
                    );
                    if (idx !== -1) {
                        this.state.detalleCompra[idx] = rEditado;
                    }
                }
                this.state.detalleCompra = [...this.state.detalleCompra];
                this.recalcularTotalDesdeCompra();
            },
            cancel: () => {},
        });
    }

    onEliminarDetalleCompra(index) {
        if (index >= 0 && index < this.state.detalleCompra.length) {
            this.state.detalleCompra.splice(index, 1);
            this.state.detalleCompra.forEach((item, i) => {
                item.numero = i + 1;
            });
            this.state.detalleCompra = [...this.state.detalleCompra];
            this.recalcularTotalDesdeCompra();
        }
    }

    onDescargarPDF() {
        if (!this.state.PDF) {
            this.notification.add("No hay PDF para descargar", { type: "warning" });
            return;
        }
        try {
            let base64 = this.state.PDF;
            if (base64.startsWith("data:")) {
                base64 = base64.split(",")[1];
            }
            const byteCharacters = atob(base64);
            const byteNumbers = new Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            const blob = new Blob([new Uint8Array(byteNumbers)], { type: "application/pdf" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = this.state.PDFNombre || "contrato_proveedor.pdf";
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch (e) {
            this.notification.add("Error al descargar: " + e.message, { type: "danger" });
        }
    }

    onPdfChange(base64, filename) {
        this.state.PDF = base64;
        this.state.PDFNombre = filename;
        this.state.editado = true;
    }

    async obtenerPDF() {
        if (!this.state.pedidoId || this.state.pedidoId === 0) {
            return;
        }
        try {
            const resultado = await this.orm.call(
                "rastreo.pedido",
                "obtener_pdf",
                [
                    this.state.pedidoId,
                    this.state.documentoNombre
                ]
            );
            if (resultado && resultado.success) {
                this.state.PDF = resultado.pdf || "";
                this.state.PDFNombre = resultado.filename || "";
            }
        } catch (e) {
            this.notification.add("Hubo un error al obtener el PDF: " + (e.message || e), { type: "danger" });  
        }
    }

    nuevoTermino() {
        if (this.state.terminos.length >= 4) {
            this.notification.add("Solo se permite un máximo de 4 términos de pago.", { type: "warning" });
            return;
        }
        this.state.terminos.push({
            nombre: `Término ${this.state.terminos.length + 1}`,
            porcentaje: 0,
            cantidad: 0,
            fecha_compromiso: "",
        });
        this.state.editado = true;
    }

    eliminarTermino(index) {
        this.state.terminos.splice(index, 1);
        this.state.editado = true;
    }
    
    onConfirmarCambios() {
        return new Promise((resolve) => {
            this.dialogService.add(ConfirmationDialog, {
                title: _t("¿Estás seguro?"),
                body: _t("¿Esta seguro de hacer estos cambios?"),
                confirm: () => resolve(true),
                cancel: () => resolve(false),
            });
        });
    }

    onConfirmarInvoice() {
        return new Promise((resolve) => {
            this.dialogService.add(ConfirmationDialog, {
                title: _t("Esta Acción no se podre deshacer"),
                body: _t("¿Este es el Invoice Correcto? ") + this.state.invoice,
                confirm: () => resolve(true),
                cancel: () => resolve(false),
            });
        });
    }

    async onConfirmar() {
        if (!this.state.pedidoId) {
            this.notification.add("No hay pedido asociado", { type: "danger" });
            return;
        }
        if (!this.state.PDF) {
            this.notification.add("Necesita subir documento de contrato PDF", { type: "danger" });
            return;
        }
        if (!this.state.terminos || this.state.terminos.length === 0) {
            this.notification.add("Necesita agregar al menos un término de pago", { type: "danger" });
            return;
        }
        if (this.sumaPorcentajes !== 100) {
            this.notification.add("La suma de los porcentajes de los términos debe ser exactamente 100%", { type: "warning" });
            return;
        }
        if (this.state.totalProveedor <= 0) {
            this.notification.add("Por favor colocar un total de proveedor", { type: "warning" });
            return;
        }
        if (this.state.invoice == "") {
            this.notification.add("Por favor coloca el Invoice", { type: "warning" });
            return;
        }

        let seguir = true;
        if (this.state.editado && !this.state.nuevo) {
            seguir = await this.onConfirmarCambios();
        } else if (this.state.nuevo) {
            seguir = await this.onConfirmarInvoice();
        }
        if (seguir == false) {
            return;
        }
        
        const total = Number(this.state.totalProveedor) || 0.0;
        try {
            const resultado = await this.orm.call(
                "rastreo.pedido",
                "guardar_terminos",
                [   
                    "pdf_contrato_proveedor",
                    this.state.PDF,
                    this.state.pedidoId, 
                    this.state.PDFNombre,
                    this.state.terminos,
                    total,
                    this.state.invoice,
                    this.state.nuevo || this.state.editado,
                    this.state.origen,
                    this.state.destino,
                    this.state.ETD_contrato || false,
                    this.state.ETA_contrato || false,
                    this.state.detalleCompra,
                ]
            );
            if (resultado && resultado.success) {
                this.notification.add("Guardado exitosamente", { type: "success" }); 
                if (this.props.confirm) {
                    await this.props.confirm(this.state.terminos, this.state.totalProveedor, {
                        origen: this.state.origen,
                        destino: this.state.destino,
                        ETD_contrato: this.state.ETD_contrato,
                        ETA_contrato: this.state.ETA_contrato,
                        detalleCompra: this.state.detalleCompra,
                    });
                }
                this.props.close();  
            } else {
                this.notification.add("Hubo un error: " + (resultado.error || "desconocido"), { type: "danger" });         
            }
        } catch (e) {
            this.notification.add("Hubo un error en el servidor: " + (e.message || e), { type: "danger" });  
        }
    }

    onCancelar() {
        if (this.props.cancel) {
            this.props.cancel();
        }
        this.props.close();
    }
}