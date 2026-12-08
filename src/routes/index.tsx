import { createFileRoute } from "@tanstack/react-router";

import { EmptyBoard } from "#/features/board/EmptyBoard";

export const Route = createFileRoute("/")({ component: EmptyBoard });
