import axios from "axios";
import { getToken, rejectToken } from "../auth/session";
import { BACKEND_URL } from "../Config";

const PUBLIC_PATHS = ["/api/signin", "/api/signup"];

axios.interceptors.request.use((config) => {
  const url = config.url ?? "";
  const token = getToken();
  if (
    token &&
    url.startsWith(`${BACKEND_URL}/`) &&
    !PUBLIC_PATHS.some((path) => url === `${BACKEND_URL}${path}`)
  )
    config.headers.set("authorization", token);
  return config;
});

axios.interceptors.response.use(undefined, (error) => {
  if (axios.isAxiosError(error) && error.response?.status === 401) {
    const token = error.config?.headers.get("authorization");
    // A 401 without a token is a wrong password, not an ended session.
    if (typeof token === "string") rejectToken(token);
  }
  return Promise.reject(error);
});

/** The session guard already explains these and opens the login page. */
export function isSignedOutError(error: unknown) {
  return (
    axios.isAxiosError(error) &&
    error.response?.status === 401 &&
    !!error.config?.headers.get("authorization")
  );
}

export default axios;
