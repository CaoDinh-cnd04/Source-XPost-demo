import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../lib/axios';

export default function GoogleCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing');

  useEffect(() => {
    const code = searchParams.get('code');
    const error = searchParams.get('error');

    if (error) {
      setStatus('error');
      toast.error(`Google authorization failed: ${error}`);
      setTimeout(() => navigate('/marketing/connect'), 2000);
      return;
    }

    if (!code) {
      setStatus('error');
      navigate('/marketing/connect');
      return;
    }

    api.post('/marketing/google/callback', { code })
      .then(() => {
        setStatus('success');
        toast.success('Google account connected!');
        setTimeout(() => navigate('/marketing/connect'), 1500);
      })
      .catch(() => {
        setStatus('error');
        toast.error('Failed to exchange authorization code');
        setTimeout(() => navigate('/marketing/connect'), 2000);
      });
  }, []);

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-lg p-8 text-center max-w-sm w-full mx-4">
        {status === 'processing' && (
          <>
            <div className="w-12 h-12 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4" />
            <p className="text-gray-700 font-medium">Connecting your Google account...</p>
          </>
        )}
        {status === 'success' && (
          <>
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-gray-700 font-medium">Connected successfully!</p>
          </>
        )}
        {status === 'error' && (
          <>
            <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <p className="text-gray-700 font-medium">Connection failed</p>
          </>
        )}
      </div>
    </div>
  );
}
