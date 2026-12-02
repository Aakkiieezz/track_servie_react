import axios from 'axios';
import { handleLogout } from './auth';

const axiosInstance = axios.create({
	baseURL: import.meta.env.VITE_API_BASE_URL,
	headers: { 'Content-Type': 'application/json', },
});

axiosInstance.interceptors.request.use(
	(config) => {
		const token = localStorage.getItem('token');

		if (token)
			config.headers['Authorization'] = `Bearer ${token}`;

		if (config.data instanceof FormData)
			delete config.headers['Content-Type'];

		return config;
	},
	(error) => {
		return Promise.reject(error);
	}
);

// Global response interceptor
axiosInstance.interceptors.response.use(
	(response) => response,
	(error) => {
		const status = error.response?.status;

		if (status === 401) {
			const errorCode = error.response?.data?.code;

			if (
				errorCode === 'TOKEN_EXPIRED' ||
				errorCode === 'INVALID_TOKEN' ||
				errorCode === 'AUTHENTICATION_REQUIRED'
			)
				if (localStorage.getItem('token')) {// Avoid logging out repeatedly
					sessionStorage.setItem(
						"authMessage",
						error.response?.data?.message || "Your session has expired. Please log in again."
					);
					handleLogout((path) => { window.location.replace(path); });
				}
		}

		return Promise.reject(error);
	}
);

export default axiosInstance;