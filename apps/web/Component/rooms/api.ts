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
/** A code for each thing people can be invited to do. */
export type InviteCodes = Record<JoinRole, string>;
export const JOIN_ROLES: Array<{ value: JoinRole; label: string }> = [
  { value: "EDITOR", label: "Can edit" },
  { value: "VIEWER", label: "Can view" },
];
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
export const renameRoom = (id: number, name: string) =>
  axios.patch(`${ROOM}/${id}`, { name });
export const deleteRoom = (id: number) => axios.delete(`${ROOM}/delete/${id}`);

export const getInviteCodes = async (id: number) =>
  (await axios.get<{ codes: InviteCodes }>(`${ROOM}/${id}/invite`)).data.codes;
/** Replaces the code for one role, or both codes without one. */
export const resetInvite = async (id: number, role?: JoinRole) =>
  (
    await axios.post<{ codes: InviteCodes }>(`${ROOM}/${id}/invite/reset`, {
      role,
    })
  ).data.codes;

export const listMembers = async (id: number) =>
  (await axios.get<{ members: Member[] }>(`${ROOM}/${id}/members`)).data
    .members;
export const setMemberRole = (id: number, userId: number, role: JoinRole) =>
  axios.patch(`${ROOM}/${id}/members/${userId}`, { role });
/** Also used to leave a room. */
export const removeMember = (id: number, userId: number) =>
  axios.delete(`${ROOM}/${id}/members/${userId}`);

/** Names that differ only in case or spacing count as the same. */
export const sameName = (a: string, b: string) =>
  [a, b]
    .map((name) => name.trim().replace(/\s+/g, " ").toLowerCase())
    .every((name, _, [first]) => name === first);

/** K7PM4XQD is easier to read out as K7PM-4XQD. */
export const formatCode = (code: string) =>
  `${code.slice(0, 4)}-${code.slice(4)}`;
