import { createFileRoute } from "@tanstack/react-router";

import { NoBoards } from "#/features/board/NoBoards";

export const Route = createFileRoute("/")({ component: NoBoards });
