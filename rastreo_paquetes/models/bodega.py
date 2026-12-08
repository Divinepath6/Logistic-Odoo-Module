from odoo import models, fields, api

class rastreo_bodega(models.Model):
    _name = 'rastreo.bodega'
    _description = 'Clase para guardar una bodega de un cliente'
    
    bodega_cliente_id = fields.Many2one(
        'rastreo.bodega_cliente',
        string='Bodega del cliente',
        required=True,
        ondelete='cascade',
    )
    nombre = fields.Char(
        string='Nombre de la bodega'
    )   
    descripcion = fields.Char(
        string='Descripción de la bodega'
    )
    numero_bodega = fields.Char(
        string='Número de la bodega'
    )
    ancho = fields.Float(
        string='Ancho',
        digits=(10, 2)
    )
    largo = fields.Float(
        string='Largo', 
        digits=(10, 2)
    )
    altura_bodega = fields.Float(
        string='Altura de la bodega (m)',
        digits=(10, 2),
        default=0.0,
    )
    altura_baja = fields.Float(
        string='Altura mínima / orilla (m)',
        digits=(10, 2),
        default=0.0,
    )
    tipo_techo = fields.Selection(
        [
            ('plano', 'Plano'),
            ('caida', 'Con caída'),
            ('triangulo', 'En triángulo'),
        ],
        string='Tipo de techo',
        default='plano',
    )
    orientacion_techo = fields.Selection(
        [
            ('largo', 'A lo largo'),
            ('ancho', 'A lo ancho'),
        ],
        string='Orientación del techo',
        default='largo',
    )
    niveles = fields.Float(
        string='Niveles', 
        digits=(10, 2)
    )
    costoRack = fields.Monetary(
        string='Costo Rack',
        currency_field='currency_id'    
    )
    currency_id = fields.Many2one(
        'res.currency', 
        string='Moneda', 
        default=lambda self: self.env.company.currency_id
    )
    rack_id = fields.Many2one(
        'rastreo.rack_detalle',
        string='Rack',   
    )
    color = fields.Many2one(
        'rastreo.rack_color',
        string='Color',  
        required=False,  
    )
    separacion_arriba = fields.Integer(
        string='separacion_arriba'
    )
    separacion_abajo = fields.Integer(
        string='separacion_abajo'
    )
    separacion_izquierda = fields.Integer(
        string='separacion_izquierda'
    )
    separacion_derecha = fields.Integer(
        string='separacion_derecha'
    )
    racks_ocupados = fields.Integer(
        string='Cantidad de racks ocupados totales'
    )
    bodega_adicional_ids = fields.One2many(
        'rastreo.bodega_adicional',
        'bodega_adicional_id',  
    )
    entrada = fields.Boolean(
        string='Si tiene entreda',
        default=False,
    )
    minimo_horizontal = fields.Integer(
        string='minimo_horizontal'
    )
    minimo_vertical = fields.Integer(
        string='minimo_vertical'
    )
    
    altura_viga = fields.Float(
        string='Altura a las vigas (m)',
        digits=(10, 2),
        default=0.0,
    )
    altura_aire = fields.Float(
        string='Altura al aire (m)',
        digits=(10, 2),
        default=0.0,
    )
    foto = fields.Binary(
        string='Foto de la bodega',
        attachment=True,
    )
    foto_nombre = fields.Char(
        string='Nombre de la foto',
    )
