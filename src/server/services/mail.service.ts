import { Resend } from 'resend';
import type { TrafficLightState } from '../../types/fleet.ts';

export interface MailDeliveryResult {
  delivered: boolean;
  mocked: boolean;
  provider: 'resend' | 'mock';
  messageId?: string;
  error?: string;
}

let cachedClient: Resend | null = null;
let cachedKey = '';

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new Resend(apiKey);
    cachedKey = apiKey;
  }
  return cachedClient;
}

function getEmailFrom(): string {
  return process.env.EMAIL_FROM?.trim() || 'FleetCore OS <onboarding@resend.dev>';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function dispatchEmail(params: {
  to: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<MailDeliveryResult> {
  const recipients = Array.from(new Set(params.to.map((e) => e.trim()).filter(Boolean)));
  if (recipients.length === 0) {
    return { delivered: false, mocked: true, provider: 'mock', error: 'Sin destinatarios válidos.' };
  }

  const client = getResendClient();
  if (!client) {
    console.log(`[Resend Degraded Mode] Alerta simulada a [${recipients.join(', ')}] | ${params.subject}`);
    return { delivered: false, mocked: true, provider: 'mock' };
  }

  try {
    const { data, error } = await client.emails.send({
      from: getEmailFrom(),
      to: recipients,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    if (error) {
      return { delivered: false, mocked: false, provider: 'resend', error: error.message };
    }
    return { delivered: true, mocked: false, provider: 'resend', messageId: data?.id };
  } catch (err) {
    return {
      delivered: false,
      mocked: false,
      provider: 'resend',
      error: err instanceof Error ? err.message : 'Error enviando correo.',
    };
  }
}

export class FleetMailService {
  async sendPreventiveAlert(params: {
    recipients: string[];
    brandName: string;
    vehiclePlate: string;
    vehicleLabel: string;
    planName: string;
    trafficLight: TrafficLightState;
    statusReason: string;
    currentOdometer: number;
  }): Promise<MailDeliveryResult> {
    const severityLabel =
      params.trafficLight === 'RED'
        ? 'VENCIDO / URGENTE'
        : params.trafficLight === 'YELLOW'
          ? 'PRÓXIMO A VENCER'
          : 'AL DÍA';

    const badgeColor =
      params.trafficLight === 'RED'
        ? '#DC2626'
        : params.trafficLight === 'YELLOW'
          ? '#D97706'
          : '#16A34A';

    const html = `
      <div style="font-family:Arial,sans-serif;background:#F8FAFC;padding:24px;color:#0F172A;">
        <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;padding:24px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#475569;letter-spacing:0.06em;">
            ${escapeHtml(params.brandName)} · ALERTA DE MANTENIMIENTO
          </p>
          <h2 style="margin:0 0 12px;font-size:20px;color:#0F172A;">
            ${escapeHtml(params.planName)} — ${escapeHtml(params.vehiclePlate)}
          </h2>
          <p style="margin:0 0 16px;font-size:14px;font-weight:700;color:${badgeColor};">
            Estado Semáforo: ${severityLabel}
          </p>
          <p style="margin:0 0 12px;font-size:14px;color:#334155;">
            Vehículo: <strong>${escapeHtml(params.vehicleLabel)}</strong><br/>
            Odómetro actual: <strong>${params.currentOdometer.toLocaleString('es-ES')} km</strong><br/>
            Detalle: ${escapeHtml(params.statusReason)}
          </p>
          <p style="margin:16px 0 0;font-size:12px;color:#64748B;">
            Ingresa a FleetCore OS para programar el servicio o abrir una orden de trabajo.
          </p>
        </div>
      </div>
    `;

    const text = `[${severityLabel}] ${params.brandName}: ${params.planName} para ${params.vehiclePlate} (${params.vehicleLabel}). Odómetro: ${params.currentOdometer} km. ${params.statusReason}`;

    return dispatchEmail({
      to: params.recipients,
      subject: `[${severityLabel}] Mantenimiento ${params.vehiclePlate} · ${params.planName}`,
      html,
      text,
    });
  }
}

export const fleetMailService = new FleetMailService();
