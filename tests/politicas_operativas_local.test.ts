import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  POLITICA_OPERATIVA_DEFECTO,
  calcularCotizacionAlquiler,
  calcularCotizacionPorFechas,
  esHoraOperativaValida,
  esRangoHorarioOperativoValido,
  formatearHorarioOperativo,
  normalizarAbonoMinimoPct,
  normalizarPoliticaOperativaLocal,
  obtenerRubrosWaybillReserva,
  type ReservaClienteItem,
  type VehiculoItem,
} from '@/lib/flota';

const VEHICULO_BASE: VehiculoItem = {
  id: 'veh-ferrari-amalfi',
  marca: 'Ferrari',
  modelo: 'Amalfi 26',
  anio: 2026,
  categoria: 'AUTOMOVIL',
  categoriaEtiqueta: 'Automóvil / Sedán',
  placa: 'HVK-456',
  estado: 'DISPONIBLE',
  precioDia: 5_600_000,
  depositoGarantia: 40_000_000,
  transmision: 'Automática',
  combustible: 'Gasolina',
  capacidadPasajeros: 4,
  kilometraje: 1200,
  imagenUrl: '/img/ferrari.webp',
  descripcion: 'Gran Turismo',
  aceleracion: '3.2 s',
  velocidadMaxima: '320 km/h',
  rating: 5,
  autonomiaOdo: '1.200 km',
};

describe('Políticas operativas personalizables por flota (abono, horario y sin cobertura R2)', () => {
  it('1. Retira el cobro adicional de cobertura y peritaje R2 en cotizaciones y aplica porcentaje de abono personalizado', () => {
    const fechas8Dias = [
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
    ];

    const cot50 = calcularCotizacionPorFechas(VEHICULO_BASE, fechas8Dias, 0, 50);
    assert.equal(cot50.diasAlquiler, 8);
    assert.equal(cot50.subtotalTarifa, 44_800_000);
    assert.equal(cot50.coberturaPericial, 0);
    assert.equal(cot50.totalAlquiler, 44_800_000);
    assert.equal(cot50.abonoMinimoReserva, 22_400_000);

    const cot0 = calcularCotizacionAlquiler(VEHICULO_BASE, '2026-01-01', '2026-01-02', 0, 0);
    assert.equal(cot0.coberturaPericial, 0);
    assert.equal(cot0.totalAlquiler, 11_200_000);
    assert.equal(cot0.abonoMinimoReserva, 0);

    const cot100 = calcularCotizacionAlquiler(VEHICULO_BASE, '2026-01-01', '2026-01-02', 50_000, 100);
    assert.equal(cot100.totalAlquiler, 11_250_000);
    assert.equal(cot100.abonoMinimoReserva, 11_250_000);
  });

  it('2. Valida y normaliza horarios de salida/entrada y porcentajes de abono por flota', () => {
    assert.equal(esHoraOperativaValida('07:30'), true);
    assert.equal(esHoraOperativaValida('23:59'), true);
    assert.equal(esHoraOperativaValida('25:00'), false);
    assert.equal(esHoraOperativaValida('9:00'), false);

    assert.equal(esRangoHorarioOperativoValido('07:00', '20:00'), true);
    assert.equal(esRangoHorarioOperativoValido('18:00', '09:00'), false);
    assert.equal(esRangoHorarioOperativoValido('09:00', '09:00'), false);

    assert.equal(normalizarAbonoMinimoPct(50), 50);
    assert.equal(normalizarAbonoMinimoPct(-10), 0);
    assert.equal(normalizarAbonoMinimoPct(140), 100);
    assert.equal(normalizarAbonoMinimoPct(undefined), POLITICA_OPERATIVA_DEFECTO.abonoMinimoPct);

    const personalizada = normalizarPoliticaOperativaLocal({
      abonoMinimoPct: 50,
      horaApertura: '07:30',
      horaCierre: '21:00',
    });
    assert.deepEqual(personalizada, {
      abonoMinimoPct: 50,
      horaApertura: '07:30',
      horaCierre: '21:00',
    });
    assert.equal(
      formatearHorarioOperativo(personalizada.horaApertura, personalizada.horaCierre),
      '07:30 → 21:00'
    );

    const fallbackHorarioInvalido = normalizarPoliticaOperativaLocal({
      abonoMinimoPct: 40,
      horaApertura: '20:00',
      horaCierre: '08:00',
    });
    assert.deepEqual(fallbackHorarioInvalido, {
      abonoMinimoPct: 40,
      horaApertura: '09:00',
      horaCierre: '18:00',
    });
  });

  it('3. Waybill omite rubro de cobertura R2 en reservas nuevas y lo preserva solo si existía en contratos históricos', () => {
    const reservaNueva: ReservaClienteItem = {
      codigo: 'FLX-900001',
      creadaEn: '2026-01-01T10:00:00Z',
      vehiculo: VEHICULO_BASE,
      fechaInicio: '2026-01-01',
      fechaFin: '2026-01-02',
      diasAlquiler: 2,
      totalAlquiler: 11_200_000,
      montoReportado: 5_600_000,
      estado: 'CONFIRMADA',
      modalidadEntrega: 'PATIO_PRINCIPAL',
      sedeNombre: 'Renta Car JC',
      conductor: {
        nombreCompleto: 'Julián Osorio',
        tipoDocumento: 'CC',
        numeroDocumento: '1037645890',
        telefono: '3174188606',
        correo: 'julian@ejemplo.com',
        categoriaLicencia: 'B1',
      },
      estadoGarantia: 'CUSTODIA_ACTIVA',
    };

    const rubrosNueva = obtenerRubrosWaybillReserva(reservaNueva);
    assert.equal(
      rubrosNueva.some((r) => r.id === 'cobertura-r2'),
      false,
      'No debe incluir rubro de cobertura R2 cuando el cobro es 0'
    );

    const reservaHistorica: ReservaClienteItem = {
      ...reservaNueva,
      totalAlquiler: 12_096_000, // Con cobertura histórica del 8%
    };
    const rubrosHistorica = obtenerRubrosWaybillReserva(reservaHistorica);
    assert.equal(
      rubrosHistorica.some((r) => r.id === 'cobertura-r2' && r.monto === 896_000),
      true,
      'Debe preservar el desglose histórico cuando totalAlquiler incluye cobertura previa'
    );
  });
});
