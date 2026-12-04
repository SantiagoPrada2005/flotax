import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluarCandidataPurga } from '@/lib/retencion/purga-evidencia';
import { normalizarMimeVideo } from '@/lib/flota/video-alquiler-r2';
import { PERMISOS } from '@/lib/auth/permisos';
import { tienePermiso } from '@/lib/auth/rbac';

const DIA_MS = 86_400_000;

describe('Política de retención de evidencia (evaluarCandidataPurga)', () => {
  const ahoraMs = Date.UTC(2026, 11, 3, 12, 0, 0);

  it('excluye reservas con caso de disputa ABIERTO aunque hayan pasado más de 90 días', () => {
    const res = evaluarCandidataPurga({
      estado: 'COMPLETADA',
      evidenciaPurgadaEn: null,
      fechaCierreMs: ahoraMs - 200 * DIA_MS,
      ultimoCasoCerradoMs: null,
      tieneCasoAbierto: true,
      diasRetencion: 90,
      ahoraMs,
    });
    assert.equal(res.elegible, false);
  });

  it('reinicia el reloj desde el cierre del último caso de disputa', () => {
    const res = evaluarCandidataPurga({
      estado: 'COMPLETADA',
      evidenciaPurgadaEn: null,
      fechaCierreMs: ahoraMs - 200 * DIA_MS,
      ultimoCasoCerradoMs: ahoraMs - 10 * DIA_MS,
      tieneCasoAbierto: false,
      diasRetencion: 90,
      ahoraMs,
    });
    assert.equal(res.elegible, false);
    assert.equal(res.fechaReferenciaMs, ahoraMs - 10 * DIA_MS);
  });

  it('marca como elegible una reserva cerrada hace 91 días sin casos abiertos', () => {
    const res = evaluarCandidataPurga({
      estado: 'COMPLETADA',
      evidenciaPurgadaEn: null,
      fechaCierreMs: ahoraMs - 91 * DIA_MS,
      ultimoCasoCerradoMs: null,
      tieneCasoAbierto: false,
      diasRetencion: 90,
      ahoraMs,
    });
    assert.equal(res.elegible, true);
  });

  it('excluye reservas ya purgadas o en estado EN_CURSO', () => {
    const yaPurgada = evaluarCandidataPurga({
      estado: 'COMPLETADA',
      evidenciaPurgadaEn: new Date(ahoraMs - 5 * DIA_MS),
      fechaCierreMs: ahoraMs - 120 * DIA_MS,
      ultimoCasoCerradoMs: null,
      tieneCasoAbierto: false,
      diasRetencion: 90,
      ahoraMs,
    });
    assert.equal(yaPurgada.elegible, false);

    const enCurso = evaluarCandidataPurga({
      estado: 'EN_CURSO',
      evidenciaPurgadaEn: null,
      fechaCierreMs: ahoraMs - 120 * DIA_MS,
      ultimoCasoCerradoMs: null,
      tieneCasoAbierto: false,
      diasRetencion: 90,
      ahoraMs,
    });
    assert.equal(enCurso.elegible, false);
  });
});

describe('Validación de MIME de video recorrido 360°', () => {
  it('normaliza tipos MIME permitidos con parámetros de códec', () => {
    assert.equal(normalizarMimeVideo('video/mp4; codecs="avc1.42E01E"'), 'video/mp4');
    assert.equal(normalizarMimeVideo('video/webm;codecs=vp9'), 'video/webm');
    assert.equal(normalizarMimeVideo('VIDEO/QUICKTIME'), 'video/quicktime');
    assert.equal(normalizarMimeVideo('image/jpeg'), null);
    assert.equal(normalizarMimeVideo(null), null);
  });
});

describe('RBAC para casos de disputa (DISPUTAS_GESTIONAR)', () => {
  it('solo ADMIN, DUENO y SUPER_ADMIN pueden gestionar/cerrar disputas', () => {
    assert.equal(tienePermiso('ADMIN', PERMISOS.DISPUTAS_GESTIONAR), true);
    assert.equal(tienePermiso('DUENO', PERMISOS.DISPUTAS_GESTIONAR), true);
    assert.equal(tienePermiso('SUPER_ADMIN', PERMISOS.DISPUTAS_GESTIONAR), true);
    assert.equal(tienePermiso('ASESOR', PERMISOS.DISPUTAS_GESTIONAR), false);
    assert.equal(tienePermiso('ENCARGADO_FLOTA', PERMISOS.DISPUTAS_GESTIONAR), false);
    assert.equal(tienePermiso('ASESOR', PERMISOS.CONTRATOS_FINALIZAR), true);
  });
});
