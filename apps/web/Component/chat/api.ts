import type { ChatPage } from "@repo/common/chat";
import axios from "../axios";
import { BACKEND_URL } from "../Config";

/** A page of messages: the newest ones, or those above a message. */
export const listMessages = async (roomId: number, before?: number) =>
  (
    await axios.get<ChatPage>(`${BACKEND_URL}/api/room/${roomId}/chat`, {
      params: { before },
    })
  ).data;
