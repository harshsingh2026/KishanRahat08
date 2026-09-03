import React, { useState } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function LiveLocationCapture({ onLocation }) {
 const { t } = useLanguage();
 const [status, setStatus] = useState(null);
 const [message, setMessage] = useState('');

 const handleClick = () => {
 if (!navigator.geolocation) {
 setStatus('error');
 setMessage(t('llcNotSupported'));
 return;
 }
 setStatus('capturing');
 setMessage(t('llcRequesting'));
 navigator.geolocation.getCurrentPosition(
 (pos) => {
 const { latitude, longitude } = pos.coords;
 setStatus('success');
 setMessage(t('llcCaptured'));
 if (onLocation) onLocation({ latitude, longitude });
 },
 (err) => {
 let errMsg = t('llcUnableToRetrieve');
 switch (err.code) {
 case err.PERMISSION_DENIED:
 errMsg = t('llcPermissionDenied');
 break;
 case err.POSITION_UNAVAILABLE:
 errMsg = t('llcPositionUnavailable');
 break;
 case err.TIMEOUT:
 errMsg = t('llcTimedOut');
 break;
 default:
 errMsg = err.message || errMsg;
 }
 setStatus('error');
 setMessage(errMsg);
 },
 { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
 );
 };

 const color = status === 'error' ? '#e53935' : status === 'success' ? '#4caf50' : '#1565c0';

 return (
 <div style={{ marginBottom: '12px' }}>
 <button type='button' className='btn btn-secondary' onClick={handleClick} disabled={status === 'capturing'}>
 {status === 'capturing' ? t('llcCapturing') : t('llcGetMyLiveLocation')}
 </button>
 {message && <p style={{ marginTop: '8px', color }}>{message}</p>}
 </div>
 );
}
