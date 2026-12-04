/** @odoo-module **/
import { Component, useState } from "@odoo/owl";
import { Dialog } from "@web/core/dialog/dialog";
import { useService } from "@web/core/utils/hooks";

export class componente_detalle_etd extends Component {
    static components = { Dialog };

    setup() {
        this.orm = useService("orm");
        this.notification = useService("notification");
        const obj = this.props.objeto || {};
        this.state = useState({
            id: obj.id || 0,
            pedidoId: obj.pedidoId || 0,
            numero: obj.numero || 1,
            fecha: obj.fecha || "",
            texto: obj.texto || "",
            crearEditar: obj.crearEditar || "Crear",
            guardando: false,
        });
    }

    async onGuardar() {
        if (!this.state.fecha) {
            this.notification.add("La fecha del ETD es obligatoria", { type: "warning" });
            return;
        }
        this.state.guardando = true;
        try {
            if (this.state.crearEditar === "Crear") {
                const res = await this.orm.call(
                    "rastreo.pedido",
                    "agregar_etd",
                    [this.state.pedidoId, this.state.fecha, this.state.texto]
                );
                if (!res || !res.success) {
                    this.notification.add(res?.error || "Error al guardar el ETD", { type: "danger" });
                    return;
                }
                this.notification.add("ETD agregado correctamente", { type: "success" });
                await this.props.confirm(res.etd);
            } else {
                await this.props.confirm({
                    id: this.state.id,
                    numero: this.state.numero,
                    fecha: this.state.fecha,
                    texto: this.state.texto,
                });
            }
            this.props.close();
        } catch (e) {
            console.error(e);
            this.notification.add("Error al guardar el ETD", { type: "danger" });
        } finally {
            this.state.guardando = false;
        }
    }

    onCancelar() {
        if (this.props.cancel) {
            this.props.cancel();
        }
        this.props.close();
    }
}

componente_detalle_etd.template = "rastreo_paquetes.componente_detalle_etd";