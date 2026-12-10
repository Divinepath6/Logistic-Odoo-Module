/** @odoo-module **/
import { registry } from "@web/core/registry";
import { Component, onMounted, onPatched, onWillStart, useRef, useState, onWillUnmount } from "@odoo/owl";
import { useService } from "@web/core/utils/hooks";
import { componente_creacion_pedido } from "./componente_creacion_pedido";
import { componente_edicion_racks } from "./componente_edicion_racks";
import { componente_cargar_cotizacion } from "./componente_cargar_cotizacion";
import { componente_rack_colores_edicion } from "./componente_rack_colores_edicion";
import { ConfirmationDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { Dropdown } from "@web/core/dropdown/dropdown";
import { DropdownItem } from "@web/core/dropdown/dropdown_item";

export class PantallaPrincipal extends Component {
    static components = {
        componente_creacion_pedido,
        componente_edicion_racks,
        componente_cargar_cotizacion,
        componente_rack_colores_edicion,
        Dropdown,
        DropdownItem,
    };

    setup() {
        this.rootRef = useRef("root");
        this.filterWrapperRef = useRef("filterWrapper");

        // Referencias para sincronizar scroll horizontal superior en tabla y tarjetas
        this.tableTopScrollRef = useRef("tableTopScroll");
        this.tableContainerRef = useRef("tableContainer");
        this.kanbanTopScrollRef = useRef("kanbanTopScroll");
        this.kanbanTopScrollInnerRef = useRef("kanbanTopScrollInner");
        this.kanbanColumnsRef = useRef("kanbanColumns");

        this.notification = useService("notification");
        this.action = useService("action");
        this.orm = useService("orm");
        this.dialogService = useService("dialog");

        this._isResizing = false;
        this._colIndex = -1;
        this._startX = 0;
        this._startWidth = 0;
        this._resizeRaf = null;
        this._syncingScroll = false;

        this.state = useState({
            pedidosTodos: [],
            mostrarFiltros: false,
            estadosSeleccionados: [],
            opcionesEstado: [
                { key: "fase_inicial", label: "Fase Inicial" },
                { key: "produccion", label: "En Producción" },
                { key: "en_origen", label: "En Origen" },
                { key: "puerto_origen", label: "En Puerto de Origen" },
                { key: "agua", label: "En Mar" },
                { key: "puerto_destino", label: "Puerto de Destino" },
                { key: "camino_cliente", label: "En Camino al Cliente" },
                { key: "entregado", label: "Entregado" },
            ],

            pedidos: [],
            modoTablero: true,
            cargando: false,
            kpiClientes: { mxn: 0, usd: 0 },
            kpiProveedor: { mxn: 0, usd: 0 },
            columns: [],
            headers: [
                { label: "Estado" },
                { label: "Cotización" },
                { label: "Referencia" },
                { label: "Cliente" },
                { label: "Pendientes" },
                { label: "Saldo cliente" },
                { label: "Total cliente" },
                { label: "Saldo proveedor" },
                { label: "Total proveedor" },
                { label: "Racks" },
                { label: "Última act." },
            ],
            // 11 anchos exactos correspondientes a las 11 columnas de headers
            colWidths: [90, 100, 190, 100, 350, 90, 90, 90, 90, 75, 200],
        });

        this.onMouseMove = this.onMouseMove.bind(this);
        this.onMouseUp = this.onMouseUp.bind(this);
        this.onMouseDown = this.onMouseDown.bind(this);

        this.updateTopScrollbars = () => {
            if (!this.state.modoTablero && this.kanbanColumnsRef.el && this.kanbanTopScrollInnerRef.el) {
                this.kanbanTopScrollInnerRef.el.style.width = `${this.kanbanColumnsRef.el.scrollWidth}px`;
            }
        };

        this.onClickOutsideFilter = (ev) => {
            if (
                this.state.mostrarFiltros &&
                this.filterWrapperRef.el &&
                !this.filterWrapperRef.el.contains(ev.target)
            ) {
                this.state.mostrarFiltros = false;
            }
        };

        document.addEventListener("mousedown", this.onMouseDown);
        document.addEventListener("click", this.onClickOutsideFilter);
        window.addEventListener("resize", this.updateTopScrollbars);

        onMounted(() => this.updateTopScrollbars());
        onPatched(() => this.updateTopScrollbars());

        onWillUnmount(() => {
            document.removeEventListener("mousedown", this.onMouseDown);
            document.removeEventListener("mousemove", this.onMouseMove);
            document.removeEventListener("mouseup", this.onMouseUp);
            document.removeEventListener("click", this.onClickOutsideFilter);
            window.removeEventListener("resize", this.updateTopScrollbars);
            if (this._resizeRaf) {
                cancelAnimationFrame(this._resizeRaf);
            }
        });

        onWillStart(async () => {
            await this.cargarPedidos();
        });
        this.searchTimeout = null;
    }

    // ============================================================
    // SINCRONIZACIÓN DE SCROLL HORIZONTAL SUPERIOR (TABLA Y KANBAN)
    // ============================================================

    _syncHorizontal(sourceEl, targetEl) {
        if (this._syncingScroll || !sourceEl || !targetEl) {
            return;
        }
        this._syncingScroll = true;
        targetEl.scrollLeft = sourceEl.scrollLeft;
        requestAnimationFrame(() => {
            this._syncingScroll = false;
        });
    }

    onTableTopScroll() {
        this._syncHorizontal(this.tableTopScrollRef.el, this.tableContainerRef.el);
    }

    onTableBodyScroll() {
        this._syncHorizontal(this.tableContainerRef.el, this.tableTopScrollRef.el);
    }

    onKanbanTopScroll() {
        this._syncHorizontal(this.kanbanTopScrollRef.el, this.kanbanColumnsRef.el);
    }

    onKanbanBodyScroll() {
        this._syncHorizontal(this.kanbanColumnsRef.el, this.kanbanTopScrollRef.el);
    }

    // ============================================================
    // REDIMENSIONAMIENTO DE COLUMNAS
    // ============================================================

    onMouseDown(e) {
        if (e.target && e.target.classList.contains("resizer")) {
            this._isResizing = true;
            this._startX = e.clientX;

            const th = e.target.parentElement;
            this._colIndex = parseInt(th.getAttribute("data-col"), 10);
            this._startWidth = this.state.colWidths[this._colIndex];

            e.target.classList.add("is-resizing");

            document.addEventListener("mousemove", this.onMouseMove);
            document.addEventListener("mouseup", this.onMouseUp);
        }
    }

    onMouseMove(e) {
        if (!this._isResizing || this._colIndex === -1) return;

        const deltaX = e.clientX - this._startX;
        const newWidth = Math.max(70, this._startWidth + deltaX);

        if (this._resizeRaf) {
            cancelAnimationFrame(this._resizeRaf);
        }
        this._resizeRaf = requestAnimationFrame(() => {
            const newWidths = [...this.state.colWidths];
            newWidths[this._colIndex] = newWidth;
            this.state.colWidths = newWidths;
        });
    }

    onMouseUp() {
        this._isResizing = false;
        this._colIndex = -1;
        document.removeEventListener("mousemove", this.onMouseMove);
        document.removeEventListener("mouseup", this.onMouseUp);

        this.rootRef.el?.querySelectorAll(".resizer").forEach((r) => r.classList.remove("is-resizing"));
    }

    // ============================================================
    // ACCIONES Y CARGA DE DATOS
    // ============================================================

    onCambiarModo() {
        this.state.modoTablero = !this.state.modoTablero;
    }

    async onClickCrearPedido(ev) {
        this.dialogService.add(componente_creacion_pedido, {
            title: "Confirmación",
            confirm: async (clienteId, enDolares) => {
                const resultado = await this.crearPedido(clienteId, enDolares);
                if (resultado) {
                    this.notification.add("Exitoso", { type: "success" });
                }
            },
            cancel: () => {},
        });
    }

    async crearPedido(id, enDolares = true) {
        const resultado = await this.orm.call(
            "rastreo.pedido",
            "crear_pedido",
            [id, enDolares]
        );
        await this.cargarPedidos();
        return resultado;
    }

    async onClickCargarPedidos() {
        await this.cargarPedidos();
    }

    async onClickEditarPedido(p) {
        if (p.estado === "fase_inicial") {
            await this.action.doAction({
                type: "ir.actions.client",
                tag: "rastreo_paquetes.pantalla_croquis",
                params: { pedido_id: p.id, cliente_nombre: p.cliente_nombre, guia: p.numero_guia },
                target: "current",
            });
        } else {
            await this.action.doAction({
                type: "ir.actions.client",
                tag: "rastreo_paquetes.pantalla_pedido",
                params: { pedido_id: p.id, cliente_id: p.clienteId },
                target: "current",
            });
        }
    }

    async onclickEditarRacks() {
        this.dialogService.add(componente_edicion_racks, {
            confirm: async () => {},
            cancel: () => {},
        });
    }

    async onEditarColores() {
        try {
            this.dialogService.add(componente_rack_colores_edicion, {
                confirm: async () => {},
                cancel: () => {},
            });
        } catch (error) {
            console.error("Error al abrir el componente de colores:", error);
            this.notification.add("No se pudo abrir la gestión de colores.", { type: "danger" });
        }
    }

    onBusqueda(ev) {
        const valorBuscado = ev.target.value;
        if (this.searchTimeout) {
            clearTimeout(this.searchTimeout);
        }
        this.searchTimeout = setTimeout(() => {
            this.cargarPedidos(valorBuscado);
        }, 500);
    }

    async onCargarCotizacion() {
        this.dialogService.add(componente_cargar_cotizacion, {
            title: "¿Estás seguro?",
            body: "Introduzca la cotización",
            confirm: async (numero, estado) => {
                const resultado = await this.orm.call(
                    "rastreo.pedido",
                    "crear_pedido_cotizacion",
                    [numero, estado]
                );
                if (resultado.success) {
                    this.notification.add("Exitoso", { type: "success" });
                } else {
                    this.notification.add("Error al guardar detalle", { type: "danger" });
                }
                await this.cargarPedidos();
            },
            cancel: () => {},
        });
    }

    async onClickEliminarPedido(p) {
        this.dialogService.add(ConfirmationDialog, {
            title: "¿Estás seguro?",
            body: "Esta acción no se puede deshacer ¿Está seguro?",
            confirm: async () => {
                const resultado = await this.orm.call(
                    "rastreo.pedido",
                    "eliminar_pedido",
                    [p.id]
                );
                if (resultado.success) {
                    this.notification.add("Exitoso", { type: "success" });
                } else {
                    this.notification.add("Error al guardar detalle", { type: "danger" });
                }
                await this.cargarPedidos();
            },
            cancel: () => {},
        });
    }

    async cargarPedidos(filtro = null) {
        this.state.cargando = true;
        try {
            const resultado = await this.orm.call(
                "rastreo.pedido",
                "listar_pedidos",
                [filtro]
            );

            if (!resultado || !resultado.success) {
                this.state.pedidosTodos = [];
                this.state.pedidos = [];
                return;
            }

            const fmt = (n) => {
                const num = Number(n) || 0;
                return num.toLocaleString("es-MX", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                });
            };

            const toNum = (n) => Number(n) || 0;

            this.state.pedidosTodos = resultado.lista.map((p) => {
                const cot = p.cotizacion || {};
                const ac = p.anticipos_cliente || {};
                const ap = p.anticipos_proveedor || {};
                const det = p.detalle_cotizacion || {};
                const ult = p.ultima_actualizacion || {};
                const aviso = p.avisos || [];

                return {
                    id: p.id,
                    cliente_nombre: p.cliente_nombre || "",
                    estado: p.estado,
                    estado_nombre: p.estado_nombre || p.estado || "",
                    invoice: p.invoice || "",
                    numero_guia: p.numero_guia || "",
                    bool_contrato_proveedor: !!p.bool_contrato_proveedor,

                    aviso: aviso,
                    aviso_texto: aviso.length > 0 ? aviso.map((a) => a.texto).join(" | ") : "",
                    ultima_fecha: ult.fecha || "",
                    ultima_texto: ult.texto || "",

                    cotizacion_id: cot.id || false,
                    cotizacion_nombre: cot.nombre || "",
                    cotizacion_moneda: cot.moneda || "",
                    cotizacion_total_raw: toNum(cot.total),
                    cotizacion_total: `${fmt(cot.total)}`.trim(),

                    cliente_count_raw: toNum(ac.count),
                    cliente_total_raw: toNum(ac.total_usd),
                    cliente_saldo_raw: toNum(ac.saldo_cliente_usd),
                    cliente_acordado_raw: toNum(ac.total_acordado_usd),

                    cliente_count: String(toNum(ac.count)),
                    cliente_total: fmt(ac.total_usd),
                    cliente_saldo: fmt(ac.saldo_cliente_usd),
                    cliente_acordado: fmt(ac.total_acordado_usd),
                    cliente_saldo_usd: fmt(ac.saldo_cliente_usd),
                    cliente_saldo_mxn: fmt(ac.saldo_cliente_mxn),
                    cliente_acordado_usd: fmt(ac.total_acordado_usd),
                    cliente_acordado_mxn: fmt(ac.total_acordado_mxn),

                    cliente_pagado: toNum(ac.saldo_cliente_usd) <= 0,

                    proveedor_total_raw: toNum(ap.total),
                    proveedor_saldo_raw: toNum(ap.saldo_proveedor),
                    proveedor_acordado_raw: toNum(ap.total_acordado),

                    proveedor_count_raw: toNum(ap.count),
                    proveedor_total_usd: fmt(ap.total_usd),
                    proveedor_total_mxn: fmt(ap.total_mxn),
                    proveedor_saldo_usd: fmt(ap.saldo_proveedor_usd),
                    proveedor_saldo_mxn: fmt(ap.saldo_proveedor_mxn),
                    proveedor_acordado_usd: fmt(ap.total_acordado_usd),
                    proveedor_acordado_mxn: fmt(ap.total_acordado_mxn),

                    proveedor_count: String(toNum(ap.count)),
                    proveedor_total: fmt(ap.total_usd),
                    proveedor_saldo: fmt(ap.saldo_proveedor_usd),
                    proveedor_acordado: fmt(ap.total_acordado_usd),
                    proveedor_pagado: toNum(ap.saldo_proveedor_mxn) <= 0,

                    detalle_count_raw: toNum(det.count),
                    detalle_racks_raw: toNum(det.total_racks),
                    detalle_costo_raw: toNum(det.total_costo),

                    detalle_count: String(toNum(det.count)),
                    detalle_racks: String(toNum(det.total_racks)),
                    detalle_costo: fmt(det.total_costo),

                    _raw: p,
                };
            });

            this.state.kpiClientes = {
                mxn: fmt(resultado.kpi.cliente.mxn),
                usd: fmt(resultado.kpi.cliente.usd),
            };
            this.state.kpiProveedor = {
                mxn: fmt(resultado.kpi.proveedor.mxn),
                usd: fmt(resultado.kpi.proveedor.usd),
            };
            this.aplicarFiltroEstados();
        } catch (e) {
            console.error("Error al cargar pedidos:", e);
            this.state.pedidosTodos = [];
            this.state.pedidos = [];
        } finally {
            this.state.cargando = false;
        }
    }

    asignarColumnas() {
        const columnas = [
            { keys: ["fase_inicial"], name: "Fase Inicial" },
            { keys: ["produccion"], name: "Producción" },
            { keys: ["en_origen", "puerto_origen"], name: "Puerto Origen" },
            { keys: ["agua"], name: "En Mar" },
            { keys: ["puerto_destino"], name: "Puerto Destino" },
            { keys: ["entregado", "camino_cliente"], name: "Ultima Fase" },
        ];
        this.state.columns = columnas.map((col) => ({
            name: col.name,
            packages: this.state.pedidos.filter((p) => col.keys.includes(p.estado)),
        }));
    }

    togglePanelFiltros() {
        this.state.mostrarFiltros = !this.state.mostrarFiltros;
    }

    onToggleEstado(estadoKey) {
        const idx = this.state.estadosSeleccionados.indexOf(estadoKey);
        if (idx === -1) {
            this.state.estadosSeleccionados.push(estadoKey);
        } else {
            this.state.estadosSeleccionados.splice(idx, 1);
        }
        this.aplicarFiltroEstados();
    }

    seleccionarTodosEstados() {
        this.state.estadosSeleccionados = this.state.opcionesEstado.map((e) => e.key);
        this.aplicarFiltroEstados();
    }

    limpiarFiltrosEstado() {
        this.state.estadosSeleccionados = [];
        this.aplicarFiltroEstados();
    }

    aplicarFiltroEstados() {
        if (!this.state.estadosSeleccionados.length) {
            this.state.pedidos = [...this.state.pedidosTodos];
        } else {
            this.state.pedidos = this.state.pedidosTodos.filter((p) =>
                this.state.estadosSeleccionados.includes(p.estado)
            );
        }
        this.asignarColumnas();
    }
}

PantallaPrincipal.template = "rastreo_paquetes.pantalla_principal";
registry.category("actions").add("rastreo_paquetes.pantalla_principal", PantallaPrincipal);