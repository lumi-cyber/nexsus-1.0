import { AppItem } from '../types/nexus';

/**
 * Returns the optimal URL for opening an app depending on whether Nexus
 * is running on a mobile phone (universal app links) or desktop computer (web app).
 */
export function getDeviceAppUrl(app: AppItem, isMobile: boolean): string {
  if (!isMobile) {
    return app.url;
  }

  if (app.id === 'whatsapp' || app.url.includes('web.whatsapp.com')) {
    return 'https://wa.me/';
  }
  if (app.id === 'waze' || app.url.includes('waze.com/live-map')) {
    return 'https://waze.com/ul';
  }
  return app.url;
}
