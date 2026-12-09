/** @odoo-module **/
import { registry } from "@web/core/registry";
import { Component, useState, onWillStart, useRef, onMounted, onPatched } from "@odoo/owl";
import { useService } from "@web/core/utils/hooks";
import { ConfirmationDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { _t } from "@web/core/l10n/translation";
import { CreacionCroquis } from "./creacion_croquis";
import { calcularLayoutCroquis } from "./funcion_calcular_layout";
import { componente_detalle_racks } from "./componente_detalle_racks";
import { componente_rack_colores_escoger } from "./componente_rack_colores_escoger";
import { componente_confimacion_dolar } from "./componente_confimacion_dolar";

export class PantallaCroquis extends Component {
    static components = {
        CreacionCroquis,
        componente_detalle_racks,
        componente_rack_colores_escoger,
        componente_confimacion_dolar,
    };
    static template = "rastreo_paquetes.pantalla_croquis";

    setup() {
        this.action = useService("action");
        this.orm = useService("orm");
        this.notification = useService("notification");
        this.dialogService = useService("dialog");
        this.state = useState({
            // Valores "Generales"
            pedido: null,
            pedidoId: 0,
            nombre: "",
            guia: "",
            cargando: false,
            separacion: 15,
            rackTipos: [],
            bodegaIndex: 0,
            bodegas: [],
            clienteNombre: "",
            ubicacion: "",
            bodegaNombre: "",

            enDolares: true,
            conIva: true,

            // Opciones de impresión y entrada
            imprimirMedidas: true,
            imprimirSeparaciones: true,
            imprimirOtrosDatos: true,
            imprimirPasillos: true,
            imprimirFechaVencimiento: false,
            fechaVencimiento: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
            alineacionCroquis: "center",
            tieneEntrada: false,
            imprimirNumeracionRacks: true,

            // Detalle adicional
            detalleRacks: [],

            // Valores "de la bodega"
            rackSeleccionadomedidas: [],
            rackSeleccionadoIndex: "",
            rackSeleccionadoCosto: 0,
            tipoTecho: "plano",
            orientacionTecho: "largo",
            alturaBodega: 0,
            alturaBaja: 0,
            alturaViga: 0,
            alturaAire: 0,
            nivelesCalculados: 0,
            nivelesDisplay: "0",
            anchoBodega: 0,
            largoBodega: 0,
            comentarios: "",
            racksOcupados: 0,
            rackSeleccionadoAlmacenaje: 0.00,
            racksBase: 0,

            foto: "",
            fotoNombre: "",

            // Orillas
            sepParedArr: 30,
            sepParedAba: 30,
            sepParedIzq: 30,
            sepParedDer: 30,

            // Valores "calculables"
            anchoPasilloX: 0,
            pasillosX: 0,
            anchoPasilloY: 0,
            pasillosY: 0,

            minimoPasilloX: 50,
            minimoPasilloY: 50,

            anchoRack: 0,
            largoRack: 0,
            altoRack: 0,
            costoEstimado: 0.0,
            almacenajeTonelada: 0.0,
            porAncho: 0,
            porLargo: 0,

            // Color del rack (gris por defecto)
            colorSeleccionado: "#cccccc",
            colorSeleccionadoId: false,
            colorSeleccionadoClave: "",

            costoEstimadoTotal: 0.0,
            espacioSobranteVer: 0,
            espacioSobranteHor: 0,
            costoEstimadoDisplay: "$0.00",
            almacenajeToneladaDisplay: "0.000",
        });

        this.rackSelect = useRef("rackSelect");
        this.fotoInput = useRef("fotoInput");
        const syncRackSelect = () => {
            const el = this.rackSelect.el;
            if (!el) return;
            const target = this.state.rackSeleccionadoIndex == null
                ? ""
                : String(this.state.rackSeleccionadoIndex);
            if (el.value !== target) {
                el.value = target;
            }
        };

        onMounted(syncRackSelect);
        onPatched(syncRackSelect);

        onWillStart(async () => {
            if (this.props.action && this.props.action.params) {
                const pedidoId = this.props.action.params.pedido_id || null;
                const clienteNombre = this.props.action.params.cliente_nombre || null;
                const guia = this.props.action.params.guia || null;
                this.state.pedidoId = pedidoId;
                this.state.clienteNombre = clienteNombre;
                this.state.guia = guia;
                await this.cargarRacks();
                await this.cargarBodegaDB();
            }
        });
        this.searchTimeout = null;
    }

    obtenerAlturaMinima(tipoTecho, alturaBodega, alturaBaja, alturaViga = 0, alturaAire = 0) {
        const hBodega = Number(alturaBodega) || 0;
        const hBaja = Number(alturaBaja) || 0;
        const hViga = Number(alturaViga) || 0;
        const hAire = Number(alturaAire) || 0;

        const alturas = [hBodega];
        if (tipoTecho !== "plano") {
            alturas.push(hBaja);
        }
        if (hViga > 0) {
            alturas.push(hViga);
        }
        if (hAire > 0) {
            alturas.push(hAire);
        }

        return Math.min(...alturas);
    }

    onSeleccionarTipoTecho(tipo) {
        if (this.state.tipoTecho === tipo) return;
        this.state.tipoTecho = tipo;
        if (tipo === "plano") {
            this.state.alturaBaja = this.state.alturaBodega;
        }
        this.calcularRacks();
    }

    onSeleccionarOrientacionTecho(orientacion) {
        if (this.state.orientacionTecho === orientacion) return;
        this.state.orientacionTecho = orientacion;
        this.calcularRacks();
    }

    onAlturaTechoChange() {
        this.onCalcular();
    }

    cargarBodega(index) {
        const bodega = this.state.bodegas[index];
        if (!bodega) return;

        this.state.minimoPasilloX = bodega.minimoPasilloX ?? 50;
        this.state.minimoPasilloY = bodega.minimoPasilloY ?? 50;
        this.state.bodegaNombre = bodega.bodegaNombre;
        this.state.bodegaIndex = index;

        this.state.rackSeleccionadoIndex = bodega.rackSeleccionadoIndex !== undefined ? bodega.rackSeleccionadoIndex : "";

        const idx = parseInt(this.state.rackSeleccionadoIndex, 10);
        const rack = !isNaN(idx) ? this.state.rackTipos[idx] : null;

        if (rack) {
            this.state.rackSeleccionadoAlmacenaje = rack[3];
        } else {
            this.state.rackSeleccionadoAlmacenaje = 0;
            this.state.rackSeleccionadoIndex = "";
        }
        this.state.rackSeleccionadoCosto = bodega.rackSeleccionadoCosto || 0;

        this.state.colorSeleccionadoId = bodega.colorId || false;
        this.state.colorSeleccionado = bodega.colorHex || "#cccccc";
        this.state.colorSeleccionadoClave = bodega.colorClave || "";

        this.state.tieneEntrada = Boolean(bodega.tieneEntrada);
        this.state.racksBase = bodega.racksBase || 0;
        this.state.costoEstimado = bodega.costoEstimado || 0;
        this.state.almacenajeTonelada = bodega.almacenajeTonelada || 0;

        this.state.foto = bodega.foto || "";
        this.state.fotoNombre = bodega.fotoNombre || "";

        this.state.tipoTecho = bodega.tipoTecho || "plano";
        this.state.orientacionTecho = bodega.orientacionTecho || "largo";
        this.state.alturaBodega = Number(bodega.alturaBodega) || 0;
        this.state.alturaBaja = Number(bodega.alturaBaja) || 0;
        this.state.nivelesCalculados = Number(bodega.nivelesCalculados) || 0;
        this.state.nivelesDisplay = String(this.state.nivelesCalculados || 0);

        // Compatibilidad con cotizaciones anteriores guardadas solo con niveles
        if (!this.state.alturaBodega && Number(bodega.niveles) > 0 && rack && rack[1] && rack[1][2]) {
            this.state.alturaBodega = Number(((Number(bodega.niveles) * rack[1][2]) / 1000).toFixed(2));
        }

        const alturaMinimaTecho = this.obtenerAlturaMinima(
            this.state.tipoTecho,
            this.state.alturaBodega,
            this.state.alturaBaja
        );
        this.state.alturaViga = Number(bodega.alturaViga) || alturaMinimaTecho;
        this.state.alturaAire = Number(bodega.alturaAire) || alturaMinimaTecho;

        this.state.anchoBodega = bodega.anchoBodega;
        this.state.largoBodega = bodega.largoBodega;
        this.state.comentarios = bodega.comentarios;
        this.state.detalleRacks = bodega.detalleRacks || [];
        this.state.sepParedArr = bodega.sepParedArr;
        this.state.sepParedAba = bodega.sepParedAba;
        this.state.sepParedIzq = bodega.sepParedIzq;
        this.state.sepParedDer = bodega.sepParedDer;
        this.state.racksOcupados = bodega.racksOcupados || 0;

        if (rack && Number(this.state.anchoBodega) > 0 && Number(this.state.largoBodega) > 0 && Number(this.state.alturaBodega) > 0 && Number(this.state.rackSeleccionadoCosto) > 0) {
            this.calcularRacks(false);
        } else {
            this.state.porAncho = 0;
            this.state.porLargo = 0;
            this.state.anchoRack = 0;
            this.state.largoRack = 0;
            this.state.altoRack = 0;
            this.state.espacioSobranteHor = "0.00";
            this.state.espacioSobranteVer = "0.00";
            this.state.costoEstimadoDisplay = `$${Number(this.state.costoEstimado || 0).toFixed(2)}`;
            this.state.almacenajeToneladaDisplay = Number(this.state.almacenajeTonelada || 0).toFixed(3);
        }
    }

    crearBodegaLista() {
        this.guardarBodegaActual();
        const numero = (this.state.bodegas.length + 1);
        this.state.bodegas.push({
            minimoPasilloX: 50,
            minimoPasilloY: 50,
            bodegaNombre: "Bodega " + numero,
            rackSeleccionadoIndex: "",
            rackSeleccionadoCosto: 0,
            racksOcupados: 0,
            racksBase: 0,
            costoEstimado: 0,
            almacenajeTonelada: 0,
            tipoTecho: "plano",
            orientacionTecho: "largo",
            alturaBodega: 0,
            alturaBaja: 0,
            alturaViga: 0,
            alturaAire: 0,
            nivelesCalculados: 0,
            anchoBodega: 0,
            largoBodega: 0,
            comentarios: "",
            foto: "",
            fotoNombre: "",
            sepParedArr: 30,
            sepParedAba: 30,
            sepParedIzq: 30,
            sepParedDer: 30,
            tieneEntrada: false,
            detalleRacks: [],
            colorId: false,
            colorHex: "#cccccc",
            colorClave: "",
        });
        this.state.detalleRacks = [];
        this.state.bodegaIndex = this.state.bodegas.length - 1;

        this.cargarBodega(this.state.bodegaIndex);
    }

    guardarBodegaActual() {
        if (!this.state.bodegas.length) return;
        const idx = parseInt(this.state.rackSeleccionadoIndex, 10);
        const rackData = this.state.rackTipos[idx];
        const bodega = {
            minimoPasilloX: this.state.minimoPasilloX,
            minimoPasilloY: this.state.minimoPasilloY,
            bodegaNombre: this.state.bodegaNombre,
            rackSeleccionadoIndex: this.state.rackSeleccionadoIndex,
            rackId: rackData ? rackData[4] : false,
            rackSeleccionadoCosto: this.state.rackSeleccionadoCosto,
            tipoTecho: this.state.tipoTecho || "plano",
            orientacionTecho: this.state.orientacionTecho || "largo",
            alturaBodega: Number(this.state.alturaBodega) || 0,
            alturaBaja: Number(this.state.alturaBaja) || 0,
            alturaViga: Number(this.state.alturaViga) || 0,
            alturaAire: Number(this.state.alturaAire) || 0,
            nivelesCalculados: Number(this.state.nivelesCalculados) || 0,
            anchoBodega: this.state.anchoBodega,
            largoBodega: this.state.largoBodega,
            comentarios: this.state.comentarios,
            foto: this.state.foto || "",
            fotoNombre: this.state.fotoNombre || "",
            sepParedArr: this.state.sepParedArr,
            sepParedAba: this.state.sepParedAba,
            sepParedIzq: this.state.sepParedIzq,
            sepParedDer: this.state.sepParedDer,
            tieneEntrada: Boolean(this.state.tieneEntrada),
            racksOcupados: this.state.racksOcupados,
            detalleRacks: this.state.detalleRacks,
            colorId: this.state.colorSeleccionadoId,
            colorHex: this.state.colorSeleccionado || "#cccccc",
            colorClave: this.state.colorSeleccionadoClave,
            racksBase: this.state.racksBase,
            costoEstimado: this.state.costoEstimado,
            almacenajeTonelada: this.state.almacenajeTonelada,
        };
        this.state.bodegas[this.state.bodegaIndex] = bodega;
    }

    buscarRackPorId(id) {
        if (!id || id === 0) {
            return "";
        }
        const racks = this.state.rackTipos;
        for (let i = 0; i < racks.length; i++) {
            const rackData = racks[i];
            const rackId = rackData ? rackData[4] : false;
            if (rackId == id) {
                return i;
            }
        }
        return "";
    }

    async cargarBodegaDB() {
        try {
            const resultado = await this.orm.call(
                "rastreo.bodega_cliente",
                "obtener_bodega",
                [this.state.pedidoId]
            );
            if (resultado.success) {
                this.state.ubicacion = resultado.data.ubicacion;
                if (resultado.data && typeof resultado.data.en_dolares === "boolean") {
                    this.state.enDolares = resultado.data.en_dolares;
                }
                if (resultado.data.fecha_vencimiento) {
                    this.state.fechaVencimiento = resultado.data.fecha_vencimiento;
                }
                
                const bodegas = resultado.data.bodegas;
                this.state.bodegas = bodegas.map(b => {
                    const tipoTecho = b.tipo_techo || "plano";
                    const altBodega = Number(b.altura_bodega) || 0;
                    const altBaja = Number(b.altura_baja) || 0;
                    const altMin = this.obtenerAlturaMinima(tipoTecho, altBodega, altBaja);
                    return {
                        minimoPasilloX: b.minimo_horizontal ?? 50,
                        minimoPasilloY: b.minimo_vertical ?? 50,
                        bodegaNombre: b.nombre,
                        rackSeleccionadoIndex: this.buscarRackPorId(b.rack_id),
                        rackId: b.rack_id,
                        rackSeleccionadoCosto: b.costoRack,
                        tipoTecho: tipoTecho,
                        orientacionTecho: b.orientacion_techo || "largo",
                        alturaBodega: altBodega,
                        alturaBaja: altBaja,
                        alturaViga: Number(b.altura_viga) || altMin,
                        alturaAire: Number(b.altura_aire) || altMin,
                        niveles: Number(b.niveles) || 0,
                        nivelesCalculados: Number(b.niveles) || 0,
                        anchoBodega: b.ancho,
                        largoBodega: b.largo,
                        comentarios: b.descripcion,
                        foto: b.foto || "",
                        fotoNombre: b.foto_nombre || "",
                        sepParedArr: b.separacion_arriba,
                        sepParedAba: b.separacion_abajo,
                        sepParedIzq: b.separacion_izquierda,
                        sepParedDer: b.separacion_derecha,
                        tieneEntrada: Boolean(b.entrada ?? b.tiene_entrada),
                        racksOcupados: b.racks_ocupados,
                        colorId: b.color_id || false,
                        colorHex: b.color_hex || "#cccccc",
                        colorClave: b.color_clave || "",
                        detalleRacks: b.detalle_racks.map((a, i) => {
                            const costoTotal = a.racks_ocupados * a.costo_rack;
                            const almacenajeTotal = ((a.almacenaje / 1000) * a.racks_ocupados);
                            return {
                                numero: i + 1,
                                colorId: a.color_id,
                                colorHex: a.color_hex,
                                colorClave: a.color_clave,
                                rackClave: a.rack_clave,
                                rackNombre: a.rack_nombre,
                                rackId: a.rack_id,
                                almacenaje: (a.almacenaje / 1000),
                                productoId: a.producto_id,
                                precioUnitario: a.costo_rack,
                                cantidadRacks: a.racks_ocupados,
                                costoTotal: costoTotal,
                                almacenajeTotal: almacenajeTotal,
                                almacenajeTotalDisplay: almacenajeTotal.toFixed(3),
                                costoTotalDisplay: costoTotal.toFixed(2),
                            };
                        })
                    };
                });
            }

            if (this.state.bodegas.length === 0) {
                this.state.bodegas.push({
                    minimoPasilloX: 50,
                    minimoPasilloY: 50,
                    bodegaNombre: "Bodega 1",
                    rackSeleccionadoIndex: "",
                    rackSeleccionadoCosto: 0,
                    tipoTecho: "plano",
                    orientacionTecho: "largo",
                    alturaBodega: 0,
                    alturaBaja: 0,
                    alturaViga: 0,
                    alturaAire: 0,
                    nivelesCalculados: 0,
                    anchoBodega: 0,
                    largoBodega: 0,
                    comentarios: "",
                    sepParedArr: 30,
                    sepParedAba: 30,
                    sepParedIzq: 30,
                    sepParedDer: 30,
                    tieneEntrada: false,
                    racksOcupados: 0,
                    racksBase: 0,
                    costoEstimado: 0,
                    almacenajeTonelada: 0,
                    detalleRacks: [],
                    colorId: false,
                    colorHex: "#cccccc",
                    foto: "",
                    fotoNombre: "",
                    colorClave: "",
                });
                this.state.bodegaIndex = 0;
            }
            this.cargarBodega(0);
        } finally {
            this.state.cargando = false;
        }
    }

    async oncambiarModena(ev) {
        const valorAnterior = this.state.enDolares;
        const nuevoValor = ev.target.checked;

        ev.target.checked = valorAnterior;

        this.dialogService.add(ConfirmationDialog, {
            title: _t("¿Estás seguro?"),
            body: nuevoValor
                ? _t("¿Vas a cambiar la moneda de la cotizacion a Dolar?")
                : _t("¿Vas a cambiar la moneda de la cotizacion a Pesos?"),
            confirm: () => {
                this.state.enDolares = nuevoValor;
                ev.target.checked = nuevoValor;
            },
            cancel: () => {
                this.state.enDolares = valorAnterior;
                ev.target.checked = valorAnterior;
            },
        });
    }

    eliminarBodega(index, ev) {
        if (ev) ev.stopPropagation();
        if (this.state.bodegas.length <= 1) {
            this.notification.add("Debe haber al menos una bodega", { type: "warning" });
            return;
        }
        this.state.bodegas.splice(index, 1);
        if (this.state.bodegaIndex >= this.state.bodegas.length) {
            this.state.bodegaIndex = this.state.bodegas.length - 1;
        }
        this.cargarBodega(this.state.bodegaIndex);
    }

    async cargarRacks() {
        try {
            const resultado = await this.orm.call(
                "rastreo.rack_detalle",
                "listar_racks",
            );
            if (resultado.success) {
                this.state.rackTipos = resultado.data.map((r) => {
                    return [r.nombre, r.medidas, r.precio_unitario, (r.almacenaje / 1000), r.id];
                });
            } else {
                this.state.rackTipos = [];
            }
        } finally {
            this.state.cargando = false;
        }
    }

    async onClickCambiarEstado() {
        this.dialogService.add(ConfirmationDialog, {
            title: _t("Seguro?"),
            body: _t("Esto Cambiara la cotizacion a Pedido"),
            confirm: async () => {
                this.guardarBodegaActual();
                const r1 = await this.onClickGuardar(true);
                if (!r1 || r1.success === false || r1.id === 0) {
                    if (!r1?.validationError) {
                        this.notification.add("Ha habido un error al guardar", { type: "warning" });
                    }
                    return;
                }
                await this.cambiarEstado();
                await this.action.doAction("rastreo_paquetes.action_pantalla_principal");
            },
        });
    }

    async onClickRegresar() {
        this.guardarBodegaActual();
        await this.onClickGuardar(false);
        await this.action.doAction("rastreo_paquetes.action_pantalla_principal");
    }

    async guardarDetalle() {
        const pedidoId = this.state.pedidoId;
        try {
            return await this.orm.call(
                "rastreo.pedido",
                "guardar_detalle_cotizacion",
                [pedidoId]
            );
        } catch (e) {
            this.notification.add(
                e?.message || "Error al guardar detalle",
                { type: "danger" }
            );
            return { success: false };
        }
    }

    async cambiarEstado() {
        const pedidoId = this.state.pedidoId;
        try {
            const resultado = await this.orm.call(
                "rastreo.pedido",
                "cambiar_estado_inicial",
                [pedidoId]
            );
            this.state.pedido = resultado.data ?? resultado;
        } finally {
            this.state.cargando = false;
        }
    }

    onRackChange(ev) {
        const idx = parseInt(ev.target.value, 10);
        this.state.rackSeleccionadoIndex = isNaN(idx) ? "" : idx;

        if (isNaN(idx)) {
            this.state.racksOcupados = 0;
            this.state.racksBase = 0;
            this.state.nivelesCalculados = 0;
            this.state.nivelesDisplay = "0";
            this.state.costoEstimado = 0;
            this.state.costoEstimadoDisplay = "$0.00";
            this.state.rackSeleccionadoAlmacenaje = 0;
            this.state.rackSeleccionadoCosto = 0;
            this.state.porAncho = 0;
            this.state.porLargo = 0;
            this.guardarBodegaActual();
            return;
        }

        const [, , costo, almacenaje] = this.state.rackTipos[idx];
        this.state.rackSeleccionadoCosto = costo;
        this.state.rackSeleccionadoAlmacenaje = almacenaje;

        this.calcularRacks();
    }

    onClickCrearBodega() {
        this.guardarBodegaActual();
        this.crearBodegaLista();
    }

    onclickCambiarBodega(bodegaIndex) {
        const newIndex = parseInt(bodegaIndex, 10);
        if (isNaN(newIndex)) return;
        if (newIndex === parseInt(this.state.bodegaIndex, 10)) return;

        this.guardarBodegaActual();
        this.cargarBodega(newIndex);
    }

    onCalcular() {
        if (this.searchTimeout) {
            clearTimeout(this.searchTimeout);
        }
        this.searchTimeout = setTimeout(() => {
            this.calcularRacks();
        }, 300);
    }

    async onEditarDetalleRacks(r) {
        const esNuevo = !r;
        const fila = r || {
            numero: this.state.detalleRacks.length + 1,
            rack_nombre: '',
            producto_id: 0,
            rack_id: false,
            costo_rack: 0,
            cantidad_racks: 1,
            total: 0,
            almacenaje: 0,
            almacenajeTotal: 0,
            colorId: false,
            colorHex: "",
            colorClave: "",
        };
        fila.pedidoId = this.state.pedidoId;
        this.dialogService.add(componente_detalle_racks, {
            title: esNuevo ? _t("Nuevo Rack") : _t("Editar Rack"),
            objeto: fila,
            confirm: async (rEditado) => {
                this.state.cambioRacks = true;
                this.state.detalleRacks[rEditado.numero - 1] = rEditado;
                this.state.detalleRacks = [...this.state.detalleRacks];
                this.calcularRacks();
            },
            cancel: () => {}
        });
    }

    onEliminarDetalleRacks(r) {
        this.state.detalleRacks = this.state.detalleRacks.filter(fila => fila !== r);
        this.state.detalleRacks.forEach((fila, index) => {
            fila.numero = index + 1;
        });
        this.state.detalleRacks = [...this.state.detalleRacks];
        this.calcularRacks();
    }

    async onSeleccionarColor() {
        this.dialogService.add(componente_rack_colores_escoger, {
            confirm: (colorSeleccionado) => {
                this.state.colorSeleccionadoId = colorSeleccionado.id;
                this.state.colorSeleccionado = colorSeleccionado.color_hex;
                this.state.colorSeleccionadoClave = colorSeleccionado.clave;
                this.guardarBodegaActual();
            },
            cancel: () => {}
        });
    }

    calcularRacks(notificar = true) {
        this.guardarBodegaActual();
        const idx = parseInt(this.state.rackSeleccionadoIndex, 10);
        if (isNaN(idx) || !this.state.rackTipos[idx]) {
            if (notificar) {
                this.notification.add("Primero selecciona un rack", { type: "warning" });
            }
            return;
        }

        const separacionParedArr = (Number(this.state.sepParedArr) || 0) / 100;
        const separacionParedAba = (Number(this.state.sepParedAba) || 0) / 100;
        const separacionParedIzq = (Number(this.state.sepParedIzq) || 0) / 100;
        const separacionParedDer = (Number(this.state.sepParedDer) || 0) / 100;

        const separacionRack = 0.15;
        const minimoPasilloX = Number(this.state.minimoPasilloX) / 100 || 0;
        const minimoPasilloY = Number(this.state.minimoPasilloY) / 100 || 0;
        const anchoBodega    = Number(this.state.anchoBodega) || 0;
        const largoBodega    = Number(this.state.largoBodega) || 0;
        const tipoTecho      = this.state.tipoTecho || "plano";
        const alturaBodega   = Number(this.state.alturaBodega) || 0;
        const alturaBaja     = Number(this.state.alturaBaja) || 0;
        const alturaViga     = Number(this.state.alturaViga) || 0;
        const alturaAire     = Number(this.state.alturaAire) || 0;
        const costo          = Number(this.state.rackSeleccionadoCosto) || 0;
        const [, medidas]    = this.state.rackTipos[idx];
        const [anchoRackmm, largoRackmm, altoRackmm] = medidas;

        if (!anchoBodega || !largoBodega) {
            if (notificar) {
                this.notification.add("Ingresa ancho y largo de la bodega", { type: "warning" });
            }
            return;
        }
        if (!alturaBodega || (tipoTecho !== "plano" && !alturaBaja)) {
            if (notificar) {
                this.notification.add("Ingresa las medidas de altura de la bodega", { type: "warning" });
            }
            return;
        }
        if (!costo) {
            if (notificar) {
                this.notification.add("Ingresa un costo", { type: "warning" });
            }
            return;
        }

        const anchoRackM = anchoRackmm / 1000;
        const largoRackM = largoRackmm / 1000;
        const altoRackM  = (Number(altoRackmm) || 0) / 1000;

        const racksMathHor = ((anchoBodega - (separacionParedIzq + separacionParedDer + minimoPasilloY)) / (anchoRackM + separacionRack)) + separacionRack;
        const racksMathVer = ((largoBodega - (separacionParedArr + separacionParedAba + minimoPasilloX)) / (largoRackM + separacionRack)) + separacionRack;

        const porAncho = Math.max(0, Math.floor(racksMathHor));
        const porLargo = Math.max(0, Math.floor(racksMathVer));

        if (porAncho === 0 || porLargo === 0) {
            if (notificar) {
                this.notification.add(
                    "Con estas dimensiones y pasillos no cabe ningún rack.",
                    { type: "warning" }
                );
            }
            return;
        }

        let espacioSobranteHor = (anchoBodega - (separacionParedIzq + separacionParedDer) - ((anchoRackM + separacionRack) * porAncho)) + (separacionRack * 2);
        if (espacioSobranteHor < 0) { espacioSobranteHor = 0.00; }
        this.state.anchoPasilloY = espacioSobranteHor;
        this.state.espacioSobranteHor = espacioSobranteHor.toFixed(2);

        let espacioSobranteVer = (largoBodega - (separacionParedArr + separacionParedAba) - ((largoRackM + separacionRack) * porLargo)) + (separacionRack * 2);
        if (espacioSobranteVer < 0) { espacioSobranteVer = 0.00; }
        this.state.anchoPasilloX = espacioSobranteVer;
        this.state.espacioSobranteVer = espacioSobranteVer.toFixed(2);

        
        // Calcular niveles según el mínimo entre alturaBodega, alturaBaja, alturaViga y alturaAire
        const alturaMinima = this.obtenerAlturaMinima(
            tipoTecho,
            alturaBodega,
            alturaBaja,
            alturaViga,
            alturaAire
        );
        const niveles = altoRackM > 0
            ? Math.max(0, Math.floor((alturaMinima + 1e-6) / altoRackM))
            : 0;

        this.state.nivelesCalculados = niveles;
        this.state.nivelesDisplay = String(niveles);

        // Descontar los racks de la entrada multiplicados por el número de niveles
        const racksEntradaPorNivel = this.state.tieneEntrada
            ? (porAncho >= 2 ? 2 : 1)
            : 0;
        const racksEntradaTotal = racksEntradaPorNivel * niveles;
        const racksBase = Math.max(0, (porAncho * porLargo * niveles) - racksEntradaTotal);

        if (racksBase === 0 && notificar) {
            this.notification.add(
                "Con esta altura mínima no cabe ningún nivel del rack seleccionado.",
                { type: "warning" }
            );
        }

        let racksOcupadosTotal = racksBase;
        let costoEstimadoTotal = costo * racksBase;
        let almacenajeTotal = racksBase * Number(this.state.rackSeleccionadoAlmacenaje);

        for (let i = 0; i < this.state.detalleRacks.length; i++) {
            const r = this.state.detalleRacks[i];
            racksOcupadosTotal += Number(r.cantidadRacks) || 0;
            costoEstimadoTotal += Number(r.costoTotal) || 0;
            almacenajeTotal    += Number(r.almacenajeTotal) || 0;
        }

        this.state.racksBase = racksBase;
        this.state.racksOcupados = racksOcupadosTotal;
        this.state.costoEstimado = costoEstimadoTotal;
        this.state.almacenajeTonelada = almacenajeTotal;
        this.state.costoEstimadoDisplay = `$${costoEstimadoTotal.toFixed(2)}`;
        this.state.almacenajeToneladaDisplay = almacenajeTotal.toFixed(3);

        this.state.anchoRack = anchoRackM;
        this.state.largoRack = largoRackM;
        this.state.altoRack  = altoRackM;
        this.state.porAncho  = porAncho;
        this.state.porLargo  = porLargo;

        this.guardarBodegaActual();

        if (notificar && racksBase > 0) {
            this.notification.add(
                `Cálculo actualizado: ${this.state.costoEstimadoDisplay} (${this.state.racksOcupados} racks, ${niveles} niveles)`,
                { type: "success" }
            );
        }
    }

    validarBodegasParaConfirmar() {
        this.guardarBodegaActual();

        if (!this.state.bodegas || this.state.bodegas.length === 0) {
            this.notification.add("Debe haber al menos una bodega registrada.", { type: "warning" });
            return false;
        }

        for (let i = 0; i < this.state.bodegas.length; i++) {
            const b = this.state.bodegas[i];
            const nombreBodega = (b.bodegaNombre || "").trim() || `Bodega ${i + 1}`;
            const faltantes = [];

            const ancho = Number(b.anchoBodega) || 0;
            const largo = Number(b.largoBodega) || 0;
            const altura = Number(b.alturaBodega) || 0;
            const alturaBaja = Number(b.alturaBaja) || 0;
            const tipoTecho = b.tipoTecho || "plano";
            const costo = Number(b.rackSeleccionadoCosto) || 0;

            const idx = parseInt(b.rackSeleccionadoIndex, 10);
            const rackData = !isNaN(idx) ? this.state.rackTipos[idx] : null;
            const tieneRack = Boolean(rackData && rackData[4]);
            const tieneColor = Boolean(b.colorId && b.colorHex);

            if (ancho <= 0) faltantes.push("Ancho");
            if (largo <= 0) faltantes.push("Largo");
            if (altura <= 0) faltantes.push("Altura");
            if (tipoTecho !== "plano" && alturaBaja <= 0) faltantes.push("Segunda altura del techo");
            if (!tieneRack) faltantes.push("Rack");
            if (!tieneColor) faltantes.push("Color de rack");
            if (costo <= 0) faltantes.push("Costo");

            if (faltantes.length > 0) {
                if (this.state.bodegaIndex !== i) {
                    this.cargarBodega(i);
                }
                this.notification.add(
                    `No se puede confirmar. En "${nombreBodega}" falta completar: ${faltantes.join(", ")}.`,
                    { type: "warning" }
                );
                return false;
            }
        }

        return true;
    }

    async onClickGuardar(confimacioncotizacion = false) {
        if (typeof confimacioncotizacion !== 'boolean') confimacioncotizacion = false;

        this.guardarBodegaActual();

        if (confimacioncotizacion && !this.validarBodegasParaConfirmar()) {
            return { success: false, validationError: true };
        }

        const bodegas = this.state.bodegas.map((b, i) => {
            const idx = parseInt(b.rackSeleccionadoIndex, 10);
            const rackData = this.state.rackTipos[idx];
            const rackId = rackData ? rackData[4] : false;
            const tipoTecho = b.tipoTecho || "plano";
            const altMin = this.obtenerAlturaMinima(
                tipoTecho,
                b.alturaBodega,
                b.alturaBaja,
                b.alturaViga,
                b.alturaAire
            );
            return {
                descripcion: b.comentarios,
                nombre: b.bodegaNombre,
                numero_bodega: i + 1,
                ancho: Number(b.anchoBodega) || 0,
                largo: Number(b.largoBodega) || 0,
                tipo_techo: tipoTecho,
                orientacion_techo: b.orientacionTecho || "largo",
                altura_bodega: Number(b.alturaBodega) || 0,
                altura_baja: tipoTecho !== "plano" ? (Number(b.alturaBaja) || 0) : (Number(b.alturaBodega) || 0),
                altura_viga: Number(b.alturaViga) || altMin,
                altura_aire: Number(b.alturaAire) || altMin,
                niveles: Number(b.nivelesCalculados) || 0,
                rack_id: rackId,
                foto: b.foto || false,
                foto_nombre: b.fotoNombre || "",
                minimo_horizontal: b.minimoPasilloX || 0,
                minimo_vertical: b.minimoPasilloY || 0,

                costoRack: Number(b.rackSeleccionadoCosto) || 0,
                separacion_arriba: Number(b.sepParedArr),
                separacion_abajo: Number(b.sepParedAba),
                separacion_izquierda: Number(b.sepParedIzq),
                separacion_derecha: Number(b.sepParedDer),
                racks_ocupados: Number(b.racksOcupados),
                entrada: Boolean(b.tieneEntrada),
                color_id: b.colorId || false,
                detalle_adicional: b.detalleRacks.map((d, j) => {
                    return {
                        numero: j + 1,
                        color_id: d.colorId,
                        producto_id: d.productoId,
                        costo_rack: d.precioUnitario,
                        almacenaje_rack: d.almacenaje * 1000,
                        racks_ocupados: d.cantidadRacks,
                        rack_id: d.rackId,
                    };
                })
            };
        });
        
        const r = await this.orm.call(
            "rastreo.bodega_cliente",
            "guardar_bodega",
            [
                this.state.pedidoId,
                this.state.ubicacion, 
                this.state.fechaVencimiento,
                bodegas,
                confimacioncotizacion,
                this.state.enDolares,
                this.state.conIva,
            ]
        );
        if (r && r.id != 0) {
            this.notification.add(`Guardado exitoso`, { type: "success" });
            return r;
        } else {
            return r;
        }
    }

    async onGuardarCotizacion() {
        this.dialogService.add(ConfirmationDialog, {
            title: _t("¿Estás seguro?"),
            body: _t("Esto guardara la propuesta en el modulo de cotizaciones"),
            confirm: async () => {
                await this.onClickGuardar(true);
            },
            cancel: () => {},
        });
    }

    async onClickDescargarPDF() {
        if (this.state.cargando) return;

        for (let i = 0; i < this.state.bodegas.length; i++) {
            const b = this.state.bodegas[i];
            const tipoTecho = b.tipoTecho || "plano";
            if (
                !Number(b.anchoBodega) ||
                !Number(b.largoBodega) ||
                !Number(b.alturaBodega) ||
                (tipoTecho !== "plano" && !Number(b.alturaBaja)) ||
                !Number(b.rackSeleccionadoCosto)
            ) {
                this.notification.add(`${b.bodegaNombre}: faltan datos de medidas o altura`, { type: "warning" });
                return;
            }
        }

        this.state.cargando = true;
        try {
            this.guardarBodegaActual();
            await this.onClickGuardar(false);

            const { bodegas, costoEstimadoTotal } = this.convertirBodegasLista();

            const today = new Date();
            const dd = String(today.getDate()).padStart(2, '0');
            const mm = String(today.getMonth() + 1).padStart(2, '0');
            const yyyy = today.getFullYear();
            const formattedToday = `${dd}/${mm}/${yyyy}`;

            let formattedVencimiento = "";
            if (this.state.fechaVencimiento) {
                const [vY, vM, vD] = this.state.fechaVencimiento.split("-");
                if (vY && vM && vD) {
                    formattedVencimiento = `${vD}/${vM}/${vY}`;
                }
            }

            const datos = {
                bodegas: bodegas,
                costoEstimadoTotal: costoEstimadoTotal,
                ubicacion: this.state.ubicacion,
                clienteNombre: this.state.clienteNombre || '',
                fecha: formattedToday,
                fechaVencimiento: formattedVencimiento,
                imprimirFechaVencimiento: Boolean(this.state.imprimirFechaVencimiento),
                imprimirPasillos: Boolean(this.state.imprimirPasillos),
                imprimirNumeracionRacks: Boolean(this.state.imprimirNumeracionRacks),
                alineacionCroquis: this.state.alineacionCroquis || "left",
                imprimirMedidas: Boolean(this.state.imprimirMedidas),
                imprimirSeparaciones: Boolean(this.state.imprimirSeparaciones),
                imprimirOtrosDatos: Boolean(this.state.imprimirOtrosDatos),
            };

            const result = await this.orm.call(
                "rastreo.bodega_cliente",
                "generar_pdf_croquis",
                [datos]
            );

            if (result?.file_content) {
                const link = document.createElement('a');
                link.href = `data:application/pdf;base64,${result.file_content}`;
                link.download = result.filename;
                document.body.appendChild(link);
                link.click();
                link.remove();
            } else {
                this.notification.add("Error: no se logró generar el PDF", { type: "warning" });
            }
        } catch (error) {
            this.notification.add(error?.message || "Ocurrió un error al generar el PDF", { type: "danger" });
        } finally {
            this.state.cargando = false;
        }
    }

    convertirBodegasLista() {
        let costoEstimadoTotal = 0;
        const etiquetasTecho = {
            plano: "Plano",
            caida: "Con caída",
            triangulo: "En triángulo",
        };
        const bodegas = this.state.bodegas.map((b, i) => {
            const idx = parseInt(b.rackSeleccionadoIndex, 10);
            if (isNaN(idx) || !this.state.rackTipos[idx]) {
                return null;
            }
            const nombre = b.bodegaNombre || '';
            const separacionRack     = 0.15;
            const anchoBodega        = Number(b.anchoBodega)  || 0;
            const largoBodega        = Number(b.largoBodega)  || 0;
            const tipoTecho          = b.tipoTecho || "plano";
            const orientacionTecho   = b.orientacionTecho || "largo";
            const alturaBodega       = Number(b.alturaBodega) || 0;
            const alturaBaja         = Number(b.alturaBaja) || 0;
            const alturaViga         = Number(b.alturaViga) || 0;
            const alturaAire         = Number(b.alturaAire) || 0;
            const alturaMinima       = this.obtenerAlturaMinima(
                tipoTecho,
                alturaBodega,
                alturaBaja,
                alturaViga,
                alturaAire
            );
            const tieneEntrada       = Boolean(b.tieneEntrada);
            const minimoPasilloX     = Number(b.minimoPasilloX ?? this.state.minimoPasilloX) / 100 || 0.15;
            const minimoPasilloY     = Number(b.minimoPasilloY ?? this.state.minimoPasilloY) / 100 || 0.15;
            const separacionParedArr = Number(b.sepParedArr ?? 30) / 100;
            const separacionParedAba = Number(b.sepParedAba ?? 30) / 100;
            const separacionParedIzq = Number(b.sepParedIzq ?? 30) / 100;
            const separacionParedDer = Number(b.sepParedDer ?? 30) / 100;

            const [nombreRack, medidas, , almacenajeRack] = this.state.rackTipos[idx];
            const [anchoRackmm, largoRackmm, altoRackmm] = medidas;

            const anchoRackM = anchoRackmm / 1000;
            const largoRackM = largoRackmm / 1000;
            const altoRackM  = (Number(altoRackmm) || 0) / 1000;

            const racksMathHor = ((anchoBodega - (separacionParedIzq + separacionParedDer + minimoPasilloY)) / (anchoRackM + separacionRack)) + separacionRack;
            const racksMathVer = ((largoBodega - (separacionParedArr + separacionParedAba + minimoPasilloX)) / (largoRackM + separacionRack)) + separacionRack;

            const porAncho = Math.max(0, Math.floor(racksMathHor));
            const porLargo = Math.max(0, Math.floor(racksMathVer));

            let espacioSobranteAncho = (anchoBodega - (separacionParedIzq + separacionParedDer) - ((anchoRackM + separacionRack) * porAncho)) + (separacionRack * 2);
            if (espacioSobranteAncho < 0) { espacioSobranteAncho = 0.00; }
            const sobranteH = espacioSobranteAncho.toFixed(2);

            let espacioSobranteLargo = (largoBodega - (separacionParedArr + separacionParedAba) - ((largoRackM + separacionRack) * porLargo)) + (separacionRack * 2);
            if (espacioSobranteLargo < 0) { espacioSobranteLargo = 0.00; }
            const sobranteV = espacioSobranteLargo.toFixed(2);

            const niveles = altoRackM > 0
                ? Math.max(0, Math.floor((alturaMinima + 1e-6) / altoRackM))
                : 0;
            const racksEntradaPorNivel = tieneEntrada ? (porAncho >= 2 ? 2 : 1) : 0;
            const racksBase = Math.max(0, (porAncho * porLargo * niveles) - (racksEntradaPorNivel * niveles));

            const costoRack = Number(b.rackSeleccionadoCosto) || 0;
            let racksOcupados = racksBase;
            let costoBodega = costoRack * racksBase;
            let almacenajeNum = racksBase * almacenajeRack;

            const detalles = b.detalleRacks || [];
            for (let j = 0; j < detalles.length; j++) {
                racksOcupados += Number(detalles[j].cantidadRacks) || 0;
                costoBodega   += Number(detalles[j].costoTotal) || 0;
                almacenajeNum += Number(detalles[j].almacenajeTotal) || 0;
            }

            const almacenaje = almacenajeNum.toFixed(3);
            costoEstimadoTotal += costoBodega;

            const layout = calcularLayoutCroquis({
                anchoBodega:  anchoBodega,
                largoBodega:  largoBodega,
                anchoRack:    anchoRackM,
                largoRack:    largoRackM,
                porAncho:     porAncho,
                porLargo:     porLargo,
                pasillosX:    0,
                pasillosY:    0,
                sepParedArr:  Number(b.sepParedArr ?? 30),
                sepParedAba:  Number(b.sepParedAba ?? 30),
                sepParedIzq:  Number(b.sepParedIzq ?? 30),
                sepParedDer:  Number(b.sepParedDer ?? 30),
                almacenaje:   almacenaje,
                tieneEntrada: tieneEntrada,
            });

            return {
                bodegaNombre:     nombre,
                anchoBodega:      anchoBodega,
                largoBodega:      largoBodega,
                alturaBodega:     alturaBodega,
                alturaBaja:       alturaBaja,
                alturaViga:       alturaViga || alturaMinima,
                alturaAire:       alturaAire || alturaMinima,
                tipoTecho:        tipoTecho,
                tipoTechoLabel:   etiquetasTecho[tipoTecho] || "Plano",
                orientacionTecho: orientacionTecho,
                nivelesDisplay:   String(niveles),
                anchoRack:        anchoRackmm,
                largoRack:        largoRackmm,
                altoRack:         altoRackmm,
                tieneEntrada:     tieneEntrada,

                sepParedArr:      separacionParedArr,
                sepParedAba:      separacionParedAba,
                sepParedIzq:      separacionParedIzq,
                sepParedDer:      separacionParedDer,
                almacenaje:       almacenaje,

                sobranteH:        sobranteH || 0,
                sobranteV:        sobranteV || 0,
                porAncho:         porAncho,
                porLargo:         porLargo,
                racksOcupados:    racksOcupados,

                costoRack:        costoRack,
                costoEstimado:    costoBodega.toFixed(2),

                rackNombre:       nombreRack,
                descripcion:      b.comentarios || "",
                numero_bodega:    i + 1,

                colorHex:         b.colorHex || "#cccccc",
                colorClave:       b.colorClave || "",

                layout:           layout,
            };
        }).filter(Boolean);

        return {
            bodegas: bodegas,
            costoEstimadoTotal: costoEstimadoTotal.toFixed(2),
        };
    }

    calcularLayoutParaPDF() {
        return calcularLayoutCroquis({
            anchoBodega:   this.state.anchoBodega,
            largoBodega:   this.state.largoBodega,
            anchoRack:     this.state.anchoRack,
            largoRack:     this.state.largoRack,
            porAncho:      this.state.porAncho,
            porLargo:      this.state.porLargo,
            pasillosX:     this.state.pasillosX,
            pasillosY:     this.state.pasillosY,
            anchoPasilloX: this.state.anchoPasilloX,
            anchoPasilloY: this.state.anchoPasilloY,
            sepParedArr:   this.state.sepParedArr,
            sepParedAba:   this.state.sepParedAba,
            sepParedIzq:   this.state.sepParedIzq,
            sepParedDer:   this.state.sepParedDer,
            almacenaje:    this.state.rackSeleccionadoAlmacenaje,
            tieneEntrada:  this.state.tieneEntrada,
        });
    }

    get totalesGlobales() {
        let totalRacks = 0;
        let totalCosto = 0;
        let totalAlmacenaje = 0;

        for (let i = 0; i < this.state.bodegas.length; i++) {
            if (i === this.state.bodegaIndex) {
                totalRacks += Number(this.state.racksOcupados) || 0;
                totalCosto += Number(this.state.costoEstimado) || 0;
                totalAlmacenaje += Number(this.state.almacenajeTonelada) || 0;
            } else {
                const b = this.state.bodegas[i];
                totalRacks += Number(b.racksOcupados) || 0;
                totalCosto += Number(b.costoEstimado) || 0;
                totalAlmacenaje += Number(b.almacenajeTonelada) || 0;
            }
        }

        return {
            cantidadBodegas: this.state.bodegas.length,
            racksOcupados: totalRacks,
            costoEstimadoDisplay: `$${totalCosto.toFixed(2)}`,
            almacenajeToneladaDisplay: totalAlmacenaje.toFixed(3),
        };
    }
    get fotoPreviewSrc() {
        const b64 = this.state.foto;
        if (!b64) return "";
        if (b64.startsWith("data:")) return b64;
        let mime = "image/jpeg";
        if (b64.startsWith("iVBOR")) mime = "image/png";
        else if (b64.startsWith("R0lGOD")) mime = "image/gif";
        else if (b64.startsWith("UklGR")) mime = "image/webp";
        return `data:${mime};base64,${b64}`;
    }

    abrirSelectorFoto() {
        if (this.fotoInput.el) {
            this.fotoInput.el.click();
        }
    }

    onFotoChange(ev) {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            this.notification.add("Selecciona un archivo de imagen válido (JPG, PNG, WEBP).", {
                type: "warning",
            });
            ev.target.value = "";
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const result = reader.result || "";
            const base64 = result.includes(",") ? result.split(",")[1] : result;
            this.state.foto = base64;
            this.state.fotoNombre = file.name;
            this.guardarBodegaActual();
        };
        reader.readAsDataURL(file);
        ev.target.value = "";
    }

    onEliminarFoto() {
        this.state.foto = "";
        this.state.fotoNombre = "";
        this.guardarBodegaActual();
    }
}

PantallaCroquis.template = "rastreo_paquetes.pantalla_croquis";
registry.category("actions").add("rastreo_paquetes.pantalla_croquis", PantallaCroquis);