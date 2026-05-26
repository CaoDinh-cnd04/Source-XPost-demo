import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../lib/axios';

export default function FacebookCallback() {
    const [params] = useSearchParams();
    const called = useRef(false);

    useEffect(() => {
        if (called.current) return;
        called.current = true;

        const code = params.get('code');
        const error = params.get('error');

        if (error || !code) {
            window.opener?.postMessage({
                type: 'SOCIAL_AUTH_CALLBACK',
                platform: 'facebook',
                success: false,
                message: params.get('error_description') || 'Xác thực Facebook thất bại.',
            }, '*');
            window.close();
            return;
        }

        api.post('/social/auth/facebook/exchange', { code })
            .then(res => {
                window.opener?.postMessage({
                    type: 'SOCIAL_AUTH_CALLBACK',
                    platform: 'facebook',
                    success: true,
                    data: res.data,
                }, '*');
            })
            .catch(err => {
                window.opener?.postMessage({
                    type: 'SOCIAL_AUTH_CALLBACK',
                    platform: 'facebook',
                    success: false,
                    message: err.response?.data?.message || 'Lỗi kết nối Facebook.',
                }, '*');
            })
            .finally(() => window.close());
    }, [params]);

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
            <div className="text-center">
                <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                <p className="text-gray-600 font-medium">Đang xác thực Facebook...</p>
            </div>
        </div>
    );
}
