"use client";
import React, { useState } from "react";
import Input from "@repo/ui/input";
import { Button } from "@repo/ui/button";
import axios from "../axios";
import { useNotification } from "../notification/notification";
import { BACKEND_URL } from "../Config";
import { apiErrorMessage } from "../canvas-ui/errors";
import { signIn } from "./session";

function Login({ isLoginTrue }: { isLoginTrue: (e: boolean) => void }) {
  const { addNotification } = useNotification();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [processing, setProcessing] = useState(false);

  async function handleLogin() {
    if (email == "" || password == "") {
      addNotification("error", "Fill all the required Fields");
      return;
    }

    try {
      setProcessing(true);

      const res = await axios.post(`${BACKEND_URL}/api/signin`, {
        email,
        password,
      });
      addNotification("success", res.data.message);
      setProcessing(false);
      signIn(res.data.token);
    } catch (error) {
      addNotification(
        "error",
        apiErrorMessage(error, "Logging in failed. Try again."),
      );
      setProcessing(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3 mb-5 text-white">
        <div className="text-4xl font-bold ">Welcome Back,</div>
      </div>
      <form
        className="flex flex-col gap-5 w-full"
        onSubmit={(event) => event.preventDefault()}
      >
        <Input
          size="w-full"
          onChangeHandle={(email) => setEmail(email)}
          place="Email"
        />
        <Input
          size="w-full"
          type="password"
          onChangeHandle={(password) => setPassword(password)}
          place="Password"
        />
        <div>
          <Button
            processing={processing}
            size="w-full"
            onClickHandler={() => {
              handleLogin();
            }}
            className="primary"
          >
            {processing ? "Logging in......" : "Log In"}
          </Button>
        </div>
        <div className="flex gap-1  items-center justify-center text-white">
          <div>Don&apos;t have an account?</div>
          <button
            type="button"
            className="text-[#89e5f5] font-bold"
            onClick={() => {
              isLoginTrue(false);
            }}
          >
            Sign Up Now
          </button>
        </div>
      </form>
    </>
  );
}

export default Login;
