export type InviteErrorKind =
  | 'already_used'
  | 'expired'
  | 'invalid'
  | 'email_mismatch'
  | 'other';

export interface InviteErrorInfo {
  kind: InviteErrorKind;
  hint: string;
  suggestLogin: boolean;
}

export function extractInviteToken(
  routerSearch: string,
  windowSearch = ''
): string | null {
  const fromRouter = new URLSearchParams(routerSearch || '').get('invite');
  const fromWindow = new URLSearchParams(windowSearch || '').get('invite');
  const raw = (fromRouter || fromWindow || '').trim();
  if (!raw) return null;

  // Recover exact 64-hex token if stray trailing punctuation was appended when copying from chat.
  const hexPrefix = raw.match(/^([0-9a-f]{64})(?:[^0-9a-f].*)?$/i);
  if (hexPrefix) {
    return hexPrefix[1];
  }

  return raw;
}

export function buildInviteUrl(
  origin: string,
  pathname: string,
  token: string
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanPath = !pathname || pathname === '/' ? '/' : pathname;
  return `${cleanOrigin}${cleanPath}#/login?invite=${encodeURIComponent(token.trim())}`;
}

export function buildInviteWhatsAppUrl(params: {
  name?: string;
  email?: string;
  link: string;
}): string {
  const greeting = params.name?.trim() ? `Olá, ${params.name.trim()}!` : 'Olá!';
  const emailLine =
    params.email && !params.email.endsWith('.invalid')
      ? `\nE-mail para ativação: ${params.email.trim().toLowerCase()}`
      : '';

  const text = `${greeting} Você recebeu um convite para acessar o ProRunLB.

Abra o link abaixo, confirme seu e-mail e escolha sua senha de acesso (mínimo de 8 caracteres):${emailLine}
${params.link}

O convite é individual, válido por 7 dias e funciona apenas uma única vez. Depois de criar a senha, acesse pelo endereço principal do aplicativo.`;

  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function classifyInviteError(message: string | null | undefined): InviteErrorInfo {
  const text = (message || '').toLowerCase();

  if (text.includes('já foi utilizado') || (text.includes('já utilizado') && !text.includes('inválido'))) {
    return {
      kind: 'already_used',
      hint: 'Se você já criou sua senha anteriormente (ou clicou duas vezes), sua conta já está ativa. Clique abaixo para entrar com seu e-mail e senha.',
      suggestLogin: true,
    };
  }

  if (text.includes('expirou') && !text.includes('inválido')) {
    return {
      kind: 'expired',
      hint: 'Os links de convite valem por 7 dias. Peça ao treinador para gerar um novo link em Acessos ProRun.',
      suggestLogin: false,
    };
  }

  if (text.includes('convite inválido') || text.includes('expirado ou já utilizado')) {
    return {
      kind: 'invalid',
      hint: 'Isso acontece se você já ativou este convite antes (tente entrar normalmente com seu e-mail e senha abaixo), se passaram mais de 7 dias desde o envio ou se o link foi copiado incompleto.',
      suggestLogin: true,
    };
  }

  if (text.includes('mesmo e-mail')) {
    return {
      kind: 'email_mismatch',
      hint: 'Digite exatamente o e-mail que o treinador informou ao gerar o convite (sem espaços extras).',
      suggestLogin: false,
    };
  }

  return {
    kind: 'other',
    hint: '',
    suggestLogin: false,
  };
}
