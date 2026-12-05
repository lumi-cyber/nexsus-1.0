import { useEffect, useState } from 'react';

export interface DevicePlatformInfo {
  isMobile: boolean;
  isTouch: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isMac: boolean;
  supportsDisplayMedia: boolean;
  supportsSpeechRecognition: boolean;
}

function detectPlatform(): DevicePlatformInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isMobile: false,
      isTouch: false,
      isIOS: false,
      isAndroid: false,
      isMac: false,
      supportsDisplayMedia: false,
      supportsSpeechRecognition: false,
    };
  }

  const ua = navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/.test(ua);
  const isMac = /mac/.test(ua) && !isIOS;
  const isCoarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const isNarrow = window.innerWidth < 1024;
  const isTouch = isCoarse || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const isMobile = isIOS || isAndroid || (isCoarse && isNarrow);

  const supportsDisplayMedia = Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function'
  );

  const win = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  const supportsSpeechRecognition = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);

  return {
    isMobile,
    isTouch,
    isIOS,
    isAndroid,
    isMac,
    supportsDisplayMedia,
    supportsSpeechRecognition,
  };
}

export function useDevicePlatform(): DevicePlatformInfo {
  const [info, setInfo] = useState<DevicePlatformInfo>(() => detectPlatform());

  useEffect(() => {
    const update = () => setInfo(detectPlatform());
    window.addEventListener('resize', update);
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', update);

    return () => {
      window.removeEventListener('resize', update);
      mq?.removeEventListener?.('change', update);
    };
  }, []);

  return info;
}
