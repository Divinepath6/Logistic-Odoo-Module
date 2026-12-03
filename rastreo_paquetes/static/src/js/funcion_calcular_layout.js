/** @odoo-module **/

export function calcularLayoutCroquis(props) {
    const anchoBodega  = Number(props.anchoBodega) || 0;
    const largoBodega  = Number(props.largoBodega) || 0;
    const anchoRack    = Number(props.anchoRack)   || 0;
    const largoRack    = Number(props.largoRack)   || 0;
    const porAncho     = Number(props.porAncho)    || 0;
    const porLargo     = Number(props.porLargo)    || 0;
    const tieneEntrada = Boolean(props.tieneEntrada);

    // Largo
    const separacionParedArr = Number(props.sepParedArr) / 100 || 0.30;
    const separacionParedAba = Number(props.sepParedAba) / 100 || 0.30;
    // Ancho
    const separacionParedIzq = Number(props.sepParedIzq) / 100 || 0.30;
    const separacionParedDer = Number(props.sepParedDer) / 100 || 0.30;

    if (!anchoBodega || !largoBodega || !porAncho || !porLargo) {
        return { valido: false, ancho: 0, largo: 0, racks: [], pasillos: [], bordePath: "" };
    }
    const SEP_RACK = 0.15;

    const espacioOcupadoRacksX = (porAncho * anchoRack) + ((porAncho - 1) * SEP_RACK);
    const espacioOcupadoRacksY = (porLargo * largoRack) + ((porLargo - 1) * SEP_RACK);

    let anchoPasilloX = 0;
    let anchoPasilloY = 0;

    if (porAncho > 1) {
        anchoPasilloX = (anchoBodega - (separacionParedIzq + separacionParedDer)) - (espacioOcupadoRacksX - SEP_RACK);
        if (anchoPasilloX < 0) anchoPasilloX = 0;
    }

    if (porLargo > 1) {
        anchoPasilloY = (largoBodega - (separacionParedArr + separacionParedAba)) - (espacioOcupadoRacksY - SEP_RACK);
        if (anchoPasilloY < 0) anchoPasilloY = 0;
    }

    const racksIzq = Math.ceil(porAncho / 2);
    const racksArr = Math.ceil(porLargo / 2);

    const anchoSVG = 800;
    const altoSVG  = 500;
    const padding  = 40;

    const areaW  = anchoSVG - (2 * padding);
    const areaH  = altoSVG  - (2 * padding);
    const escalaX = areaW / anchoBodega;
    const escalaY = areaH / largoBodega;
    const escala  = Math.min(escalaX, escalaY);

    const anchoDibujo = anchoBodega * escala;
    const largoDibujo = largoBodega * escala;
    const offsetX = padding + (areaW - anchoDibujo) / 2;
    const offsetY = padding + (areaH - largoDibujo) / 2;

    const racks = [];

    for (let i = 0; i < porAncho; i++) {
        for (let j = 0; j < porLargo; j++) {
            // Si hay entrada arriba, quitar los 2 racks que flanquean el pasillo vertical en la fila superior (j === 0)
            if (tieneEntrada && j === 0) {
                if (porAncho >= 2 && (i === racksIzq - 1 || i === racksIzq)) {
                    continue;
                }
                if (porAncho === 1 && i === 0) {
                    continue;
                }
            }

            let sumPasilloX = (i >= racksIzq && porAncho > 1) ? (anchoPasilloX - SEP_RACK) : 0;
            let sumPasilloY = (j >= racksArr && porLargo > 1) ? (anchoPasilloY - SEP_RACK) : 0;

            const xm = separacionParedIzq + (i * (anchoRack + SEP_RACK)) + sumPasilloX;
            const ym = separacionParedArr + (j * (largoRack + SEP_RACK)) + sumPasilloY;

            racks.push({
                id: `r-${i}-${j}`,
                col: i + 1,
                row: j + 1,
                x: offsetX + xm * escala,
                y: offsetY + ym * escala,
                w: anchoRack * escala,
                h: largoRack * escala,
            });
        }
    }

    const pasillos = [];

    if (porAncho > 1) {
        const px = separacionParedIzq + (racksIzq * anchoRack) + ((racksIzq - 1) * SEP_RACK);
        pasillos.push({
            id: `px-central`,
            x: offsetX + px * escala,
            y: offsetY + separacionParedArr * escala,
            w: anchoPasilloX * escala,
            h: (largoBodega - (separacionParedArr + separacionParedAba)) * escala,
            orientacion: "vertical",
        });
    }

    if (porLargo > 1) {
        const py = separacionParedArr + (racksArr * largoRack) + ((racksArr - 1) * SEP_RACK);
        pasillos.push({
            id: `py-central`,
            x: offsetX + separacionParedIzq * escala,
            y: offsetY + py * escala,
            w: (anchoBodega - (separacionParedIzq + separacionParedDer)) * escala,
            h: anchoPasilloY * escala,
            orientacion: "horizontal",
        });
    }

    // Construcción del perímetro de la bodega (con hueco en la pared superior si tieneEntrada = true)
    const x1 = offsetX;
    const y1 = offsetY;
    const x2 = offsetX + anchoDibujo;
    const y2 = offsetY + largoDibujo;

    let bordePath = `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2} L ${x1} ${y2} Z`;
    let entradaCentroX = offsetX + anchoDibujo / 2;

    if (tieneEntrada) {
        const wRackPx = anchoRack * escala;
        let entradaX1 = offsetX + anchoDibujo * 0.4;
        let entradaX2 = offsetX + anchoDibujo * 0.6;

        if (porAncho >= 2) {
            const xRackIzq = offsetX + (separacionParedIzq + (racksIzq - 1) * (anchoRack + SEP_RACK)) * escala;
            const xRackDer = offsetX + (separacionParedIzq + racksIzq * (anchoRack + SEP_RACK) + (anchoPasilloX - SEP_RACK)) * escala;
            entradaX1 = Math.max(x1 + 8, xRackIzq + wRackPx * 0.35);
            entradaX2 = Math.min(x2 - 8, xRackDer + wRackPx * 0.65);
        } else {
            const xUnico = offsetX + separacionParedIzq * escala;
            entradaX1 = Math.max(x1 + 8, xUnico);
            entradaX2 = Math.min(x2 - 8, xUnico + wRackPx);
        }

        entradaCentroX = (entradaX1 + entradaX2) / 2;
        bordePath = `M ${entradaX2} ${y1} L ${x2} ${y1} L ${x2} ${y2} L ${x1} ${y2} L ${x1} ${y1} L ${entradaX1} ${y1}`;
    }

    return {
        valido: true,
        ancho: anchoDibujo,
        largo: largoDibujo,
        offsetX,
        offsetY,
        racks,
        pasillos,
        bordePath,
        tieneEntrada,
        entradaCentroX,
        anchoSVG,
        altoSVG,
        escala,
    };
}