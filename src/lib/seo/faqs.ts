/**
 * Preguntas frecuentes canónicas de FlotaX.
 * Única fuente de verdad compartida entre el marcado HTML visible y los esquemas JSON-LD `FAQPage`.
 */

export interface FaqSeoItem {
  readonly question: string;
  readonly answer: string;
  readonly category: 'reservas' | 'pagos' | 'entrega' | 'peritaje' | 'patios';
}

export const FAQS_LANDING: readonly FaqSeoItem[] = [
  {
    question: '¿Necesito tarjeta de crédito para alquilar un vehículo?',
    answer:
      'Aceptamos tarjetas de crédito, tarjetas débito y transferencias electrónicas por PSE o Nequi tanto para el abono inicial de la reserva como para el depósito de garantía según la categoría del vehículo.',
    category: 'pagos',
  },
  {
    question: '¿Puedo modificar o cancelar mi reserva?',
    answer:
      'Sí. Puedes consultar el estado de tu reserva y solicitar modificaciones o cancelaciones desde tu portal de cliente con tu sesión o enlace de seguimiento antes de la entrega en patio.',
    category: 'reservas',
  },
  {
    question: '¿Qué incluye la tarifa diaria mostrada en FlotaX?',
    answer:
      'Cada unidad exhibe su tarifa diaria clara en pesos colombianos (COP), el depósito de garantía requerido, el kilometraje aplicable y el registro fotográfico pericial certificado al entregar y recibir.',
    category: 'pagos',
  },
  {
    question: '¿Cómo funciona la entrega rápida en patio o a domicilio?',
    answer:
      'Al llegar al patio o recibir en la dirección acordada dentro de la zona de cobertura, el asesor valida tus documentos, completa el acta digital de entrega con fotos y entrega el vehículo en minutos sin formularios de papel.',
    category: 'entrega',
  },
  {
    question: '¿Qué es la inspección pericial fotográfica en la nube?',
    answer:
      'Antes de salir y al regresar, se documentan el odómetro, el nivel de energía o combustible y el estado exterior e interior con fotografías cifradas e inmutables para proteger tanto al conductor como al patio.',
    category: 'peritaje',
  },
];

export const FAQS_GENERALES: readonly FaqSeoItem[] = [
  ...FAQS_LANDING,
  {
    question: '¿Qué documentos necesito para alquilar si soy extranjero en Colombia?',
    answer:
      'Debes presentar tu pasaporte vigente y una licencia de conducción física o digital válida y vigente de tu país de origen acorde con la categoría del vehículo (auto o motocicleta).',
    category: 'reservas',
  },
  {
    question: '¿Cuál es la edad mínima para alquilar un carro, una moto o una patineta?',
    answer:
      'Para automóviles, SUVs y utilitarios la edad mínima es de 21 años con licencia categoría B1 o C1 vigente. Para motocicletas y patinetas eléctricas la edad mínima es de 18 años.',
    category: 'reservas',
  },
  {
    question: '¿Las unidades tienen SOAT y revisión técnico-mecánica al día?',
    answer:
      'Sí. El sistema bloquea automáticamente de la disponibilidad pública cualquier vehículo automotor que tenga SOAT o revisión técnico-mecánica vencida.',
    category: 'peritaje',
  },
  {
    question: '¿Cómo se devuelve el depósito de garantía al finalizar el alquiler?',
    answer:
      'Una vez el personal de patio completa la inspección de retorno y confirma que la unidad regresa sin novedades ni saldos pendientes, el depósito de garantía se liquida y libera según el medio de pago registrado.',
    category: 'pagos',
  },
];

export const FAQS_B2B_PATIOS: readonly FaqSeoItem[] = [
  {
    question: '¿Cómo protege FlotaX a mi patio contra la fuga de clientes?',
    answer:
      'Cada sede recibe un enlace y código QR exclusivo (/c/tu-patio). Cuando un prospecto ingresa por tu enlace, la experiencia prioriza únicamente tu inventario y atribuye comercialmente al cliente a tu local.',
    category: 'patios',
  },
  {
    question: '¿Puedo controlar entregas, devoluciones, caja y contratos desde el celular?',
    answer:
      'Sí. FlotaX está diseñado mobile-first para operar en patio con una sola mano: inspecciones fotográficas de salida y retorno, contratos digitales, control de caja, fianzas y alertas de documentos.',
    category: 'patios',
  },
  {
    question: '¿Qué categorías de flota soporta la plataforma?',
    answer:
      'Puedes administrar automóviles sedán, camionetas SUV, motocicletas, patinetas eléctricas y utilitarios con plantillas de inspección pericial adaptadas a cada tipo de unidad.',
    category: 'patios',
  },
  {
    question: '¿Cómo empiezo a publicar la flota de mi rentadora en FlotaX?',
    answer:
      'Creas tu cuenta sin contraseñas, completas el asistente de creación de patio con ciudad, dirección y horario operativo, y cargas tus primeras unidades con fotos y tarifas diarias.',
    category: 'patios',
  },
];
