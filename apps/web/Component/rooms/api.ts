import type { CanvasElement } from "@repo/canvas-engine";
import type { RoomRole } from "../canvas Logic/types";
import axios from "../axios";
import { BACKEND_URL } from "../Config";

export type Room = {
  id: number;
  name: string;
  role: RoomRole;
};
export type RoomEntry = Room & {
  createdAt: string;
  editedAt: string;
  /** How many people drew in it in the last two minutes. */
  drawing: number;
  members: { userId: number; name: string }[];
};
export type Activity = {
  userId: number;
  name: string;
  verb: "added" | "changed" | "removed" | "cleared";
  count: number;
  noun: "shape" | "text" | "line" | "stroke" | "image" | "graph";
  at: string;
};
export type JoinRole = Exclude<RoomRole, "OWNER">;
export type Invite = { code: string; joinRole: JoinRole };
export type Member = { userId: number; name: string; role: RoomRole };

const ROOM = `${BACKEND_URL}/api/room`;

export const listRooms = async () =>
  (await axios.get<{ rooms: RoomEntry[] }>(`${BACKEND_URL}/api/rooms`)).data
    .rooms;
export const listActivity = async (id: number) =>
  (await axios.get<{ activity: Activity[] }>(`${ROOM}/${id}/activity`)).data
    .activity;
/** The shapes on a canvas, for drawing a preview of it. */
export const listElements = async (id: number) =>
  (await axios.get<{ elements?: CanvasElement[] }>(`${ROOM}/${id}/canvas`)).data
    .elements ?? [];
export const createRoom = async (name: string) =>
  (await axios.post<{ room: Room }>(ROOM, { name })).data.room;
export const joinRoom = async (code: string) =>
  (await axios.post<{ room: Room }>(`${ROOM}/join`, { code })).data.room;
export const getRoom = async (id: string) =>
  (await axios.get<{ room: Room }>(`${ROOM}/${encodeURIComponent(id)}/details`))
    .data.room;
export const updateRoom = (
  id: number,
  change: { name?: string; joinRole?: JoinRole },
) => axios.patch(`${ROOM}/${id}`, change);
export const deleteRoom = (id: number) => axios.delete(`${ROOM}/delete/${id}`);

export const getInvite = async (id: number) =>
  (await axios.get<Invite>(`${ROOM}/${id}/invite`)).data;
export const resetInvite = async (id: number) =>
  (await axios.post<Invite>(`${ROOM}/${id}/invite/reset`)).data;

export const listMembers = async (id: number) =>
  (await axios.get<{ members: Member[] }>(`${ROOM}/${id}/members`)).data
    .members;
export const setMemberRole = (id: number, userId: number, role: JoinRole) =>
  axios.post(`${ROOM}/${id}/members`, { userId, role });
/** Also used to leave a room. */
export const removeMember = (id: number, userId: number) =>
  axios.delete(`${ROOM}/${id}/members/${userId}`);

/** K7PM4XQD is easier to read out as K7PM-4XQD. */
export const formatCode = (code: string) =>
  `${code.slice(0, 4)}-${code.slice(4)}`;
