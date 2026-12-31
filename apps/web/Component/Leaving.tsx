"use client";

import { Component, createContext, useContext, type ReactNode } from "react";

const LeavingContext = createContext(false);
/** For what is shown outside of its parent, where the styles do not reach. */
export const useLeaving = () => useContext(LeavingContext);

type Props = { children: ReactNode; ms?: number };
type State = { last: ReactNode; leaving: boolean; run: number };

/**
 * Keeps what was in it for a moment after it is gone, so that it can be seen
 * leaving. Meanwhile it cannot be used. How it leaves is up to the styles
 * under [data-leaving] in globals.css.
 */
export class Leaving extends Component<Props, State> {
  state: State = { last: null, leaving: false, run: 0 };
  private timer?: ReturnType<typeof setTimeout>;

  static getDerivedStateFromProps({ children }: Props, state: State) {
    if (children)
      return {
        last: children,
        leaving: false,
        // Opened again before it was gone: that is a new one.
        run: state.leaving ? state.run + 1 : state.run,
      };
    return state.last && !state.leaving ? { leaving: true } : null;
  }

  componentDidUpdate(_: Props, before: State) {
    if (this.state.leaving === before.leaving) return;
    clearTimeout(this.timer);
    if (this.state.leaving)
      this.timer = setTimeout(
        () => this.setState({ last: null, leaving: false }),
        this.props.ms ?? 180,
      );
  }

  componentWillUnmount() {
    clearTimeout(this.timer);
  }

  render() {
    const { last, leaving, run } = this.state;
    if (!last) return null;
    return (
      <LeavingContext.Provider value={leaving}>
        <div
          key={run}
          inert={leaving}
          data-leaving={leaving || undefined}
          className="contents"
        >
          {last}
        </div>
      </LeavingContext.Provider>
    );
  }
}
