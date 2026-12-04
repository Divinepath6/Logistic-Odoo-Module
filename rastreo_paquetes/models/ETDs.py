from odoo import models, fields

class rastreo_etds(models.Model):
    _name = 'rastreo.etds'
    _description = 'Clase para guardar ETDs'
    _order = 'numero desc'

    pedido_id = fields.Many2one(
        'rastreo.pedido', 
        string='Pedido', 
        ondelete='cascade',
        required=True
    )
    numero = fields.Integer(
        string='Número de ETD (Número más alto, ETD más reciente)',
        required=True
    )
    texto = fields.Char(
        string='Texto o motivo del ETD'
    )
    fecha = fields.Date(
        string='Fecha acordada con el proveedor',
        required=True
    )