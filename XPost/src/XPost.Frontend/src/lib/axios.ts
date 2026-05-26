import axios from 'axios';
import toast from 'react-hot-toast';

export const API_BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? 'https://post-api.mangxuyenviet.vn' : 'http://localhost:5243');

const api = axios.create({
    baseURL: `${API_BASE_URL}/api`,
});

api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

let isRedirecting = false;
let isLoggingOut = false;

export const setLoggingOut = () => { isLoggingOut = true; };

api.interceptors.response.use(
    (response) => response,
    (error) => {
        const status = error.response?.status;
        const requestUrl = error.config?.url || '';

        // 401 = JWT session expired → redirect to login
        if (status === 401) {
            if (isLoggingOut) return new Promise(() => {});

            if (!requestUrl.includes('/auth/login') && !requestUrl.includes('/auth/register')) {
                if (!isRedirecting) {
                    isRedirecting = true;
                    localStorage.removeItem('token');
                    toast.error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', { duration: 3000 });
                    setTimeout(() => {
                        window.location.href = '/login';
                    }, 1500);
                }
                return new Promise(() => {});
            }
        }

        // 400 with ProblemDetails from social endpoints (Facebook/Instagram page token expired)
        // Surface the backend message as a toast so the user knows what to fix,
        // but do NOT clear the JWT or redirect to login.
        if (status === 400) {
            const detail = error.response?.data?.detail || error.response?.data?.title;
            if (detail && (detail.includes('Token') || detail.includes('Access Token'))) {
                toast.error(detail, { duration: 5000 });
                return Promise.reject(error);
            }
        }

        return Promise.reject(error);
    }
);

export default api;
