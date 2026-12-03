from odoo import models, fields

class rastreo_compra_detalle(models.Model):
    _name = 'rastreo.compra_detalle'
    _description = 'Clase para guardar el detalle de cada pedido'

    color = fields.Many2one(
        'rastreo.rack_color',
        string='Color',  
        required=False,  
    )
    
    costo_rack = fields.Monetary(
        string='costo individual del rack',
        currency_field='currency_id'    
    )
    
    product_id = fields.Many2one(
        'product.product',
        string='Producto',
        required=True,
        ondelete='restrict',
    )
    rack_id = fields.Many2one(
        'rastreo.rack_detalle',
        string='Id del rack',
        required=False, 
        ondelete='set null', 
    )

    currency_id = fields.Many2one(
        'res.currency', 
        string='Moneda', 
        default=lambda self: self.env.company.currency_id
    )

    cantidad_racks = fields.Integer(
        string='Cantidad de racks acordados', 
    )
    
    pedido_id = fields.Many2one(
        'rastreo.pedido',
        string='Pedido',
        required=True,   
        ondelete='cascade',  
    )