/**
 * Contenidos estructurados E-E-A-T, requisitos operativos y marco legal de FlotaX en Colombia.
 */

export interface SeccionInformativaSeo {
  readonly titulo: string;
  readonly parrafos: readonly string[];
  readonly lista?: readonly string[] | undefined;
}

export const SECCIONES_REQUISITOS: readonly SeccionInformativaSeo[] = [
  {
    titulo: '1. Documento de identidad oficial',
    parrafos: [
      'Todo conductor titular debe presentar su documento original vigente al momento de retirar el vehículo en patio o recibirlo a domicilio.',
    ],
    lista: [
      'Ciudadanos colombianos: Cédula de Ciudadanía física o digital.',
      'Extranjeros residentes: Cédula de Extranjería vigente.',
      'Turistas internacionales: Pasaporte vigente y sello o registro de ingreso.',
    ],
  },
  {
    titulo: '2. Licencia de conducción vigente por categoría',
    parrafos: [
      'La licencia debe encontrarse activa, sin suspensiones y corresponder exactamente al tipo de unidad reservada.',
    ],
    lista: [
      'Carros sedán, SUVs y utilitarios: Categoría B1 o C1 vigente.',
      'Motocicletas: Categoría A1 (hasta 125 cc) o A2 (más de 125 cc) vigente.',
      'Patinetas eléctricas: Documento de identidad vigente y mayoría de edad (18+).',
      'Turistas extranjeros: Licencia vigente de su país de origen acorde con la categoría.',
    ],
  },
  {
    titulo: '3. Edad mínima y validación de seguridad',
    parrafos: [
      'Por cobertura de pólizas y seguridad vial, aplican edades mínimas diferenciadas según el vehículo:',
    ],
    lista: [
      'Automóviles, camionetas SUV y utilitarios: 21 años cumplidos.',
      'Motocicletas y patinetas eléctricas: 18 años cumplidos.',
    ],
  },
  {
    titulo: '4. Medio de pago y depósito de garantía reembolsable',
    parrafos: [
      'Puedes confirmar tu reserva con abono inicial o pago total y cubrir el depósito de garantía reembolsable al momento de la entrega.',
    ],
    lista: [
      'Aceptamos tarjeta de crédito, tarjeta débito, PSE, Nequi y transferencia verificada según la sede.',
      'El depósito de garantía se liquida y libera al completar la inspección de retorno sin novedades ni saldos pendientes.',
    ],
  },
] as const;

export const SECCIONES_PRIVACIDAD: readonly SeccionInformativaSeo[] = [
  {
    titulo: '1. Marco legal y autorización (Ley 1581 de 2012)',
    parrafos: [
      'FlotaX protege los datos personales recolectados conforme a la Ley 1581 de 2012, el Decreto 1377 de 2013 y las normas colombianas de Habeas Data.',
      'Los datos de identificación, contacto, licencia de conducción y ubicación de entrega a domicilio se tratan exclusivamente para validar la identidad del conductor, gestionar reservas, emitir el contrato de arrendamiento y brindar soporte operativo.',
    ],
  },
  {
    titulo: '2. Evidencia fotográfica y peritaje en la nube (R2)',
    parrafos: [
      'Las fotografías y videos de inspección de salida y retorno se almacenan con cifrado en Cloudflare R2 bajo políticas de retención configurables por cada patio para respaldar la transparencia del estado del vehículo.',
      'Una vez cerrado el contrato a paz y salvo y vencido el periodo de retención configurado por la sede, la evidencia operativa de entrega y devolución se depura automáticamente.',
    ],
  },
  {
    titulo: '3. Derechos del titular (ARCO)',
    parrafos: [
      'Como titular de los datos personales puedes conocer, actualizar, rectificar o solicitar la supresión de tu información cuando no exista un deber legal o contractual vigente que impida su eliminación.',
    ],
    lista: [
      'Contacto de privacidad: soporte@flotax.innovaweb.pro',
      'Puedes consultar y actualizar tus datos básicos directamente desde tu perfil en la plataforma.',
    ],
  },
] as const;

export const SECCIONES_TERMINOS: readonly SeccionInformativaSeo[] = [
  {
    titulo: '1. Naturaleza del servicio y reserva',
    parrafos: [
      'FlotaX conecta a conductores verificados con patios y operadores de flotas habilitados en Colombia. Cada reserva está sujeta a confirmación de disponibilidad, verificación documental y suscripción del acta de entrega digital.',
    ],
  },
  {
    titulo: '2. Uso responsable y comparendos / fotomultas',
    parrafos: [
      'Al suscribir el contrato de alquiler y recibir la guarda material del vehículo, el arrendatario asume la responsabilidad directa por infracciones de tránsito y fotodetecciones ocurridas durante el periodo de tenencia efectiva, de conformidad con las Sentencias C-038 de 2020 y C-321 de 2022 de la Corte Constitucional.',
    ],
  },
  {
    titulo: '3. Inspección de salida, retorno, mora y devolución de fianza',
    parrafos: [
      'El estado físico, kilometraje u horómetro y nivel de combustible o batería se registran en el acta pericial de entrega y se contrastan al retorno. Los retrasos injustificados en la devolución o novedades de daño no cubiertas generan la liquidación correspondiente conforme a las políticas visibles de cada sede.',
    ],
  },
] as const;
