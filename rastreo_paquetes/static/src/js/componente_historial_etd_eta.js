/** @odoo-module **/
import { Component, useState } from "@odoo/owl";
import { Dialog } from "@web/core/dialog/dialog";
import { useService } from "@web/core/utils/hooks";
import { _t } from "@web/core/l10n/translation";
import { componente_detalle_etd } from "./componente_detalle_etd";
import { componente_detalle_eta } from "./componente_detalle_eta";

export class componente_historial_etd_eta extends Component {
    static template = "rastreo_paquetes.componente_historial_etd_eta";
    static components = { Dialog };
    static props = {
        close: Function,
        title: { type: String, optional: true },
        objeto: Object,
        confirm: { type: Function, optional: true },
    };

    setup() {
        this.orm = useService("orm");
        this.notification = useService("notification");
        this.dialogService = useService("dialog");

        const obj = this.props.objeto || {};
        this.state = useState({
            tipo: obj.tipo || "ETD", // 'ETD' | 'ETA'
            pedidoId: obj.pedidoId || 0,
            lista: obj.lista ? [...obj.lista] : [],
            cargando: false,
        });
    }

    get esEtd() {
        return this.state.tipo === "ETD";
    }

    get tituloDialogo() {
        return this.esEtd ? _t("Historial de ETDs") : _t("Historial de ETAs");
    }

    async recargarLista() {
        if (!this.state.pedidoId) return;
        this.state.cargando = true;
        try {
            const res = await this.orm.call(
                "rastreo.pedido",
                "cargar_pedido",
                [this.state.pedidoId]
            );
            if (res && res.success && res.data) {
                const origen = this.esEtd ? res.data.lista_etds : res.data.lista_etas;
                this.state.lista = (origen || []).map((e, index) => ({
                    id: e.id || 0,
                    numero: e.numero || index + 1,
                    fecha: e.fecha || "",
                    texto: e.texto || "",
                }));
            }
        } catch (e) {
            console.error(e);
        } finally {
            this.state.cargando = false;
        }
    }

    onAgregarNuevo() {
        const esEtd = this.esEtd;
        const componente = esEtd ? componente_detalle_etd : componente_detalle_eta;
        const objetoModal = {
            crearEditar: "Crear",
            id: 0,
            pedidoId: this.state.pedidoId,
            numero: this.state.lista.length + 1,
            fecha: "",
            texto: "",
        };

        this.dialogService.add(componente, {
            title: esEtd ? _t("Agregar Nuevo ETD") : _t("Agregar Nueva ETA"),
            objeto: objetoModal,
            confirm: async () => {
                await this.recargarLista();
                if (this.props.confirm) {
                    await this.props.confirm();
                }
            },
            cancel: () => {},
        });
    }

    onCerrar() {
        this.props.close();
    }
}