export const CUSTOMER_LOGO_STORAGE_KEY = 'cement.customerLogoDataUrl';
export const BRANDING_EVENT_NAME = 'cement-branding-change';

export const readCustomerLogo = () => {
    if (typeof window === 'undefined') return '';
    try {
        return window.localStorage.getItem(CUSTOMER_LOGO_STORAGE_KEY) || '';
    } catch {
        return '';
    }
};

export const saveCustomerLogo = (dataUrl: string) => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(CUSTOMER_LOGO_STORAGE_KEY, dataUrl);
    window.dispatchEvent(new Event(BRANDING_EVENT_NAME));
};

export const clearCustomerLogo = () => {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(CUSTOMER_LOGO_STORAGE_KEY);
    window.dispatchEvent(new Event(BRANDING_EVENT_NAME));
};
