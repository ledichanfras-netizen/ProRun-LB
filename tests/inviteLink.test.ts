import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInviteUrl,
  buildInviteWhatsAppUrl,
  classifyInviteError,
  extractInviteToken,
} from '../utils/inviteLink';

test('extractInviteToken reads router or window search and strips stray punctuation on 64-hex tokens', () => {
  const validHex = 'a'.repeat(64);
  assert.equal(extractInviteToken(`?invite=${validHex}`), validHex);
  assert.equal(extractInviteToken(`?invite=  ${validHex}.  `), validHex);
  assert.equal(extractInviteToken('', `?invite=${validHex}`), validHex);
  assert.equal(extractInviteToken('?foo=bar', ''), null);
});

test('buildInviteUrl and buildInviteWhatsAppUrl generate clean single-use invite message', () => {
  const token = 'b'.repeat(64);
  const url = buildInviteUrl('https://prorunlb.onrender.com', '/', token);
  assert.equal(url, `https://prorunlb.onrender.com/#/login?invite=${token}`);

  const waUrl = buildInviteWhatsAppUrl({
    name: 'Carlos',
    email: 'Carlos@Example.com',
    link: url,
  });
  const decoded = decodeURIComponent(waUrl.split('?text=')[1]);
  assert.match(decoded, /Olá, Carlos!/);
  assert.match(decoded, /E-mail para ativação: carlos@example\.com/);
  assert.match(decoded, new RegExp(token));
});

test('classifyInviteError distinguishes already-used, expired, combined legacy, and email mismatch errors', () => {
  assert.equal(
    classifyInviteError('Este convite já foi utilizado.').kind,
    'already_used'
  );
  assert.equal(classifyInviteError('Este convite já foi utilizado.').suggestLogin, true);

  assert.equal(
    classifyInviteError('Este convite expirou (validade de 7 dias).').kind,
    'expired'
  );
  assert.equal(classifyInviteError('Este convite expirou.').suggestLogin, false);

  const legacyCombined = classifyInviteError(
    'Não foi possível concluir. Convite inválido, expirado ou já utilizado. Solicite um novo link ao treinador.'
  );
  assert.equal(legacyCombined.kind, 'invalid');
  assert.equal(legacyCombined.suggestLogin, true);

  assert.equal(
    classifyInviteError('Informe o mesmo e-mail que recebeu o convite.').kind,
    'email_mismatch'
  );
});
