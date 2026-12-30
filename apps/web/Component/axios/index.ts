import axios from "axios";
import { checkSession } from "../auth/session";
import { BACKEND_URL } from "../Config";

const isOurs = (url = "") => url.startsWith(`${BACKEND_URL}/`);

axios.interceptors.request.use((config) => {
  // Sends the session cookie, which only our own server may have.
  if (isOurs(config.url)) config.withCredentials = true;
  return config;
});

axios.interceptors.response.use(undefined, (error) => {
  if (isSignedOutError(error)) void checkSession();
  return Promise.reject(error);
});

/** The session guard already explains these and opens the login page. */
export function isSignedOutError(error: unknown) {
  return (
    axios.isAxiosError(error) &&
    error.response?.status === 401 &&
    isOurs(error.config?.url)
  );
}

export default axios;
