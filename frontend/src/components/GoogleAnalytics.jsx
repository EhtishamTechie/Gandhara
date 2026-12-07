import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import logger from '../utils/logger';

const GA_MEASUREMENT_ID = 'G-RL5LEWV0H7';

/**
 * The standard gtag queue, set up at once: events are kept in dataLayer and
 * sent when the library arrives, so the first page view is not lost.
 */
const ensureGtag = () => {
  if (window.gtag) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js reads the arguments object itself
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID, {
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    send_page_view: false // page views are sent on route changes below
  });
};

/** The library itself (~155 KB) loads once the page has finished and gone idle. */
const loadGtagWhenIdle = () => {
  const inject = () => {
    if (document.querySelector(`script[src*="gtag/js?id=${GA_MEASUREMENT_ID}"]`)) return;
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    script.onerror = () => logger.log('Google Analytics blocked by ad blocker or privacy settings');
    document.head.appendChild(script);
  };
  const whenIdle = () => (window.requestIdleCallback ? window.requestIdleCallback(inject, { timeout: 4000 }) : setTimeout(inject, 1500));
  if (document.readyState === 'complete') whenIdle();
  else window.addEventListener('load', whenIdle, { once: true });
};

const GoogleAnalytics = () => {
  const location = useLocation();

  useEffect(() => {
    try {
      ensureGtag();
      loadGtagWhenIdle();
    } catch (error) {
      logger.error('Google Analytics initialization failed:', error);
    }
  }, []);

  // A page view on every route change, the first one included (queued until gtag.js loads)
  useEffect(() => {
    try {
      ensureGtag();
      window.gtag('event', 'page_view', {
        page_path: location.pathname,
        page_title: document.title,
        page_location: window.location.href
      });
    } catch {
      // Silent fail — likely blocked by ad blocker
    }
  }, [location]);

  return null;
};

export default GoogleAnalytics;
