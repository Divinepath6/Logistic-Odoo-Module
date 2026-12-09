from odoo import models, fields, api
from odoo.exceptions import UserError
import base64
import json

class rastreo_bodega_cliente(models.Model):
    _name = 'rastreo.bodega_cliente'
    _description = 'Clase para guardar la relacion entre bodegas'

    pedido_id = fields.Many2one(
        'rastreo.pedido',
        string='Pedido',
        required=True,
        ondelete='cascade',
    )

    bodegas_ids = fields.One2many(
        'rastreo.bodega',
        'bodega_cliente_id',
        string='Bodegas',
    )
    ubicacion = fields.Char(
        string='Ubicación de la bodega',
    )
    fecha_vencimiento = fields.Date(
        string='fecha_vencimiento',
        default=False
    )
    en_dolares = fields.Boolean(
        string='Si la cotizacion esta hecha en dolares',
        default=True,
    )

    @api.model
    def guardar_bodega(self, pedido_id, ubicacion, fecha_vencimiento, bodegas, guardar_cotizacion, en_dolares=True, con_iva=True):
        if not pedido_id:
            raise UserError("Bodega: Debes indicar un pedido")

        if not bodegas:
            raise UserError("Bodega: Debes enviar al menos una bodega")

        pedido = self.env['rastreo.pedido'].browse(pedido_id)
        if not pedido.exists():
            raise UserError("El pedido indicado no existe.")

        if not pedido.sale_order_id:
            raise UserError("El pedido no tiene una cotización de Odoo vinculada.")

        es_dolares = bool(en_dolares)
        aplicar_iva = bool(con_iva)

        codigo_moneda = 'USD' if es_dolares else 'MXN'
        moneda_activa = self.env['res.currency'].with_context(active_test=False).search(
            [('name', '=', codigo_moneda)], limit=1
        )
        if not moneda_activa:
            raise UserError(f"No se encontró la moneda {codigo_moneda} en Odoo.")
        if not moneda_activa.active:
            moneda_activa.sudo().write({'active': True})

        Pricelist = self.env['product.pricelist']
        domain_pricelist = [('currency_id', '=', moneda_activa.id)]

        if aplicar_iva:
            pricelist = Pricelist.search(domain_pricelist + [('name', 'ilike', 'IVA')], limit=1)
            if not pricelist:
                pricelist = Pricelist.search(domain_pricelist, limit=1)
        else:
            pricelist = Pricelist.search(domain_pricelist + [('name', 'not ilike', 'IVA')], limit=1)
            if not pricelist:
                pricelist = Pricelist.search(domain_pricelist, limit=1)

        if not pricelist:
            pricelist = Pricelist.sudo().create({
                'name': f"Tarifa {codigo_moneda}{' con IVA' if aplicar_iva else ''}",
                'currency_id': moneda_activa.id,
                'company_id': pedido.sale_order_id.company_id.id,
            })

        Tax = self.env['account.tax'].with_context(active_test=False)
        company_id = pedido.sale_order_id.company_id.id

        impuesto_iva_incluido = Tax.search([
            ('type_tax_use', '=', 'sale'),
            ('amount', '=', 16.0),
            ('price_include', '=', True),
            ('company_id', '=', company_id),
        ], limit=1)

        if not impuesto_iva_incluido:
            impuesto_iva_incluido = Tax.search([
                ('name', '=', 'IVA 16% Incluido'),
                ('type_tax_use', '=', 'sale'),
                ('company_id', '=', company_id),
            ], limit=1)

        if impuesto_iva_incluido:
            vals_tax = {}
            if not impuesto_iva_incluido.active:
                vals_tax['active'] = True
            if 'price_include_override' in Tax._fields:
                vals_tax['price_include_override'] = 'tax_included'
            else:
                vals_tax['price_include'] = True
            if vals_tax:
                impuesto_iva_incluido.sudo().write(vals_tax)
        else:
            impuesto_base = Tax.search([
                ('type_tax_use', '=', 'sale'),
                ('amount', '=', 16.0),
                ('company_id', '=', company_id),
            ], limit=1)
            if impuesto_base:
                copy_vals = {
                    'name': 'IVA 16% Incluido (Cotizaciones)',
                    'active': True,
                }
                if 'price_include_override' in Tax._fields:
                    copy_vals['price_include_override'] = 'tax_included'
                else:
                    copy_vals['price_include'] = True
                impuesto_iva_incluido = impuesto_base.sudo().copy(copy_vals)

        bodega_cliente = self.search([('pedido_id', '=', pedido_id)], limit=1)

        with self.env.cr.savepoint():
            # Sincronizar siempre la moneda en rastreo.pedido y rastreo.bodega_cliente
            pedido.write({
                'en_dolares': es_dolares,
                'currency_id': moneda_activa.id,
            })

            if bodega_cliente:
                bodega_cliente.write({
                    'ubicacion': ubicacion or '',
                    'fecha_vencimiento': fecha_vencimiento or False,
                    'en_dolares': es_dolares,
                })
                bodega_cliente.bodegas_ids.unlink()
            else:
                bodega_cliente = self.create({
                    'ubicacion': ubicacion or '',
                    'pedido_id': pedido.id,
                    'fecha_vencimiento': fecha_vencimiento or False,
                    'en_dolares': es_dolares,
                })

            Bodega = self.env['rastreo.bodega']
            racks_info = []
            for b in bodegas:
                rack_id = int(b.get('rack_id')) if b.get('rack_id') else False
                if not rack_id:
                    raise UserError("Cada bodega debe tener un rack asociado.")

                rack = self.env['rastreo.rack_detalle'].browse(rack_id)
                if not rack.exists() or not rack.producto_id:
                    raise UserError(
                        f"El rack {rack_id} no existe o no tiene producto de inventario."
                    )

                color_bodega_id = int(b.get('color_id')) if b.get('color_id') else False
                tiene_entrada = bool(b.get('entrada') or b.get('tiene_entrada'))
                tipo_techo = b.get('tipo_techo') if b.get('tipo_techo') in ('plano', 'caida', 'triangulo') else 'plano'
                orientacion_techo = b.get('orientacion_techo') if b.get('orientacion_techo') in ('largo', 'ancho') else 'largo'
                altura_bodega = float(b.get('altura_bodega') or 0.0)
                altura_baja = float(b.get('altura_baja') or 0.0) if tipo_techo != 'plano' else altura_bodega

                foto_b64 = b.get('foto') or False
                if isinstance(foto_b64, str) and ',' in foto_b64:
                    foto_b64 = foto_b64.split(',', 1)[1]

                bodega_creada = Bodega.create({
                    'bodega_cliente_id': bodega_cliente.id,
                    'nombre': b.get('nombre') or '',
                    'descripcion': b.get('descripcion') or '',
                    'numero_bodega': b.get('numero_bodega') or '',
                    'ancho': float(b.get('ancho') or 0.0),
                    'largo': float(b.get('largo') or 0.0),
                    'altura_bodega': altura_bodega,
                    'altura_baja': altura_baja,
                    'tipo_techo': tipo_techo,
                    'orientacion_techo': orientacion_techo,
                    'minimo_horizontal': int(b.get('minimo_horizontal') or 0),
                    'minimo_vertical': int(b.get('minimo_vertical') or 0),
                    'altura_viga': float(b.get('altura_viga') or altura_baja),
                    'altura_aire': float(b.get('altura_aire') or altura_baja),
                    'niveles': float(b.get('niveles') or 0.0),
                    'costoRack': float(b.get('costoRack') or 0.0),
                    'color': color_bodega_id,
                    'rack_id': rack.id,
                    'separacion_arriba': int(b.get('separacion_arriba') or 30),
                    'separacion_abajo': int(b.get('separacion_abajo') or 30),
                    'separacion_izquierda': int(b.get('separacion_izquierda') or 30),
                    'separacion_derecha': int(b.get('separacion_derecha') or 30),
                    'racks_ocupados': int(b.get('racks_ocupados') or 0),
                    'entrada': tiene_entrada,
                    'foto': foto_b64,
                    'foto_nombre': b.get('foto_nombre') or '',
                })

                racks_info.append({
                    'producto_': rack.producto_id,
                    'costo': float(b.get('costoRack') or 0.0),
                    'cantidad': int(b.get('racks_ocupados') or 0),
                    'rack_id': rack.id,
                    'numero': b.get('numero_bodega') or '',
                    'color': color_bodega_id,
                })

                bodega_adicional = self.env['rastreo.bodega_adicional']
                detalle_adicional = list(b.get('detalle_adicional') or [])
                for d in detalle_adicional:
                    producto_id = int(d.get('producto_id')) if d.get('producto_id') else False
                    if not producto_id:
                        raise UserError("Una bodega tiene productos no existentes en Odoo")

                    producto_ = self.env['product.product'].browse(producto_id)
                    if not producto_.exists():
                        raise UserError(f"El {producto_} no existe")

                    color_adicional_id = int(d.get('color_id')) if d.get('color_id') else False

                    bodega_adicional.create({
                        'numero': float(d.get('numero') or 0.0),
                        'costo_rack': float(d.get('costo_rack') or 0.0),
                        'almacenaje_rack': int(d.get('almacenaje_rack') or 0),
                        'racks_ocupados': float(d.get('racks_ocupados') or 0),
                        'color': color_adicional_id,
                        'producto_id': producto_.id,
                        'bodega_adicional_id': bodega_creada.id,
                        'currency_id': moneda_activa.id,
                    })
                    racks_info.append({
                        'producto_': producto_,
                        'costo': float(d.get('costo_rack') or 0.0),
                        'rack_id': int(d.get('rack_id')) if d.get('rack_id') else rack.id,
                        'cantidad': int(d.get('racks_ocupados') or 0),
                        'numero': d.get('numero') or '',
                        'color': color_adicional_id,
                    })

            sale = pedido.sale_order_id
            if not sale.exists():
                return {'success': False, 'error': "No existe la Cotización"}

            # Si solo se guarda el borrador del croquis, mantener actualizada la tarifa del sale.order
            if not guardar_cotizacion:
                if sale.state in ('draft', 'sent'):
                    sale.write({'pricelist_id': pricelist.id})
                return {'success': True, 'id': pedido.id, 'en_dolares': es_dolares}

            racks_agrupados = {}
            for info in racks_info:
                prod = info['producto_']
                costo_unitario = round(float(info['costo'] or 0.0), 4)
                color_id = int(info['color']) if info.get('color') else False
                clave = (prod.id, costo_unitario, color_id)

                if clave in racks_agrupados:
                    racks_agrupados[clave]['cantidad'] += int(info['cantidad'] or 0)
                else:
                    racks_agrupados[clave] = {
                        'producto_': prod,
                        'costo': float(info['costo'] or 0.0),
                        'cantidad': int(info['cantidad'] or 0),
                        'rack_id': info['rack_id'] or False,
                        'color': color_id,
                    }

            lineas_vals = []
            for idx_linea, info in enumerate(racks_agrupados.values(), start=1):
                prod = info['producto_']
                precio_ingresado = moneda_activa.round(float(info['costo'] or 0.0))

                if aplicar_iva and impuesto_iva_incluido:
                    # El precio unitario se queda en 190.00 y Odoo desglosa el IVA exacto
                    taxes_command = [(6, 0, [impuesto_iva_incluido.id])]
                else:
                    taxes_command = [(5, 0, 0)]

                linea_dict = {
                    'product_id': prod.id,
                    'product_uom_qty': info['cantidad'] or 1,
                    'price_unit': precio_ingresado,
                    'name': prod.name,
                    'rastreo_rack_id': info['rack_id'] or False,
                    'rastreo_color_id': info['color'] or False,
                    'rastreo_numero': str(idx_linea),
                    'tax_ids': taxes_command,
                }

                lineas_vals.append((0, 0, linea_dict))

            sale.write({
                'partner_id': pedido.cliente_id.id,
                'pricelist_id': pricelist.id,
                'order_line': [(5, 0, 0)] + lineas_vals,
            })

            pedido.write({
                'total_cliente': sale.amount_total,
                'en_dolares': es_dolares,
                'currency_id': moneda_activa.id,
            })

            detalle = self.env['rastreo.cotizacion_detalle']
            detalle.search([('pedido_id', '=', pedido_id)]).unlink()

            numero = 1
            for linea in sale.order_line:
                if linea.display_type:
                    continue

                detalle.create({
                    'numero': numero,
                    'costo_rack': moneda_activa.round(linea.price_unit),
                    'product_id': linea.product_id.id,
                    'rack_id': linea.rastreo_rack_id.id or False,
                    'color': linea.rastreo_color_id.id or False,
                    'currency_id': moneda_activa.id,
                    'cantidad_racks': int(linea.product_uom_qty),
                    'pedido_id': pedido_id,
                    'sale_order_line_id': linea.id,
                })
                numero += 1

        return {
            'id': pedido.id,
            'numero_guia': pedido.numero_guia,
            'bodega_cliente_id': bodega_cliente.id,
            'sale_order_id': pedido.sale_order_id.id,
            'sale_order_name': pedido.sale_order_id.name,
            'currency': moneda_activa.name,
            'en_dolares': es_dolares,
            'pricelist_id': pricelist.id,
        }

    @api.model
    def obtener_bodega(self, pedido_id):
        if not pedido_id:
            raise UserError("Bodega: Debes indicar un pedido")
        pedido = self.env['rastreo.pedido'].browse(pedido_id)
        if not pedido.exists():
            raise UserError("Bodega: El pedido indicado no existe.")

        bodega = self.search([('pedido_id', '=', pedido_id)], limit=1)

        # Aunque aún no existan bodegas guardadas, devolver el en_dolares real del pedido
        if not bodega.exists():
            return {
                'success': False,
                'data': {
                    'en_dolares': bool(pedido.en_dolares),
                }
            }

        # Mantener sincronizado en_dolares con rastreo.pedido
        if bodega.en_dolares != pedido.en_dolares:
            bodega.write({'en_dolares': bool(pedido.en_dolares)})

        bodegas = self.env['rastreo.bodega'].search(
            [('bodega_cliente_id', '=', bodega.id)],
            order='numero_bodega',
        )
        bodegas_lista = []
        for b in bodegas:
            detalle_racks = []
            detalle_adicional = self.env['rastreo.bodega_adicional'].search(
                [('bodega_adicional_id', '=', b.id)],
                order='numero',
            )
            foto_b64 = ''
            if b.foto:
                foto_b64 = b.foto.decode('utf-8') if isinstance(b.foto, bytes) else str(b.foto)
            for d in detalle_adicional:
                detalle_racks.append({
                    'numero': d.numero or 0,
                    'costo_rack': d.costo_rack or 0.0,
                    'almacenaje': d.almacenaje_rack or 0,
                    'racks_ocupados': d.racks_ocupados or 0,
                    'producto_id': d.producto_id.id,
                    'rack_nombre': d.producto_id.name or '',
                    'color_id': d.color.id or False,
                    'color_hex': d.color.color_hex or '',
                    'color_clave': d.color.clave or '',
                })
            bodegas_lista.append({
                'nombre': b.nombre or '',
                'bodega_cliente_id': bodega.id,
                'descripcion': b.descripcion or '',
                'numero_bodega': b.numero_bodega or '',
                'ancho': float(b.ancho or 0.0),
                'largo': float(b.largo or 0.0),
                'altura_bodega': float(b.altura_bodega or 0.0),
                'altura_baja': float(b.altura_baja or 0.0),
                'tipo_techo': b.tipo_techo or 'plano',
                'orientacion_techo': b.orientacion_techo or 'largo',
                'niveles': float(b.niveles or 0.0),
                'costoRack': float(b.costoRack or 0.0),
                'color_id': (b.color.id or False),
                'color_hex': (b.color.color_hex or ''),
                'color_clave': (b.color.clave or ''),
                'rack_id': b.rack_id.id if hasattr(b.rack_id, 'id') else int(b.rack_id or 0),
                'separacion_arriba': int(b.separacion_arriba or 30),
                'separacion_abajo': int(b.separacion_abajo or 30),
                'separacion_izquierda': int(b.separacion_izquierda or 30),
                'separacion_derecha': int(b.separacion_derecha or 30),
                'altura_viga': float(b.altura_viga or 0.0),
                'altura_aire': float(b.altura_aire or 0.0),
                'minimo_horizontal': int(b.minimo_horizontal or 0),
                'minimo_vertical': int(b.minimo_vertical or 0),
                'racks_ocupados': int(b.racks_ocupados or 0),
                'entrada': bool(b.entrada),
                'detalle_racks': detalle_racks or [],
                'foto': foto_b64,
                'foto_nombre': b.foto_nombre or '',
            })

        return {
            'success': True,
            'data': {
                'en_dolares': bool(pedido.en_dolares),
                'id': bodega.id,
                'ubicacion': bodega.ubicacion or '',
                'bodegas': bodegas_lista,
                'fecha_vencimiento': bodega.fecha_vencimiento,
            }
        }

    @api.model
    def generar_pdf_croquis(self, datos):
        company = self.env.company
        if company.logo:
            logo_b64 = company.logo.decode('utf-8') if isinstance(company.logo, bytes) else company.logo
        else:
            logo_b64 = ''
        datos['logo_b64'] = logo_b64
        datos['base_url'] = self.env['ir.config_parameter'].sudo().get_param('web.base.url') or 'http://localhost:8069'

        pdf_content, _ = self.env['ir.actions.report']._render_qweb_pdf(
            'rastreo_paquetes.report_croquis_bodega_doc',
            res_ids=[],
            data={'datos': datos},
        )
        return {
            'filename': 'croquis_bodega_%s.pdf' % (datos.get('clienteNombre') or 'cliente'),
            'file_content': base64.b64encode(pdf_content).decode('utf-8'),
            'mimetype': 'application/pdf',
        }