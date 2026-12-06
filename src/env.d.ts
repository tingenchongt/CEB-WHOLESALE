/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    admin?: {
      id: string;
      email: string;
      role: string;
      csrf: string;
      sessionId: string;
    };
  }
}
