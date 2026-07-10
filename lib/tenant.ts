// lib/tenant.ts
import { Prisma } from "@prisma/client";
import { basePrisma } from "./prisma";

// fonte única (PascalCase). A API existente (Set TENANT_MODELS) é derivada daqui.
export const TENANT_MODEL_NAMES = [
  "Account", "Category", "Transaction", "RecurringRule",
  "SinkingFund", "CardInvoice", "BudgetOverride", "SinkingFundEntry",
] as const;
export const TENANT_MODELS = new Set<string>(TENANT_MODEL_NAMES);

// Models that carry workspaceId but are intentionally NOT tenant-RLS-isolated (cross-workspace).
export const NON_TENANT_MODEL_NAMES = ["Membership", "Invite"] as const;
export const NON_TENANT_MODELS = new Set<string>(NON_TENANT_MODEL_NAMES);

/** Extension reutilizável: injeta workspaceId nos modelos tenant. */
export function tenantExtension(workspaceId: string) {
  return Prisma.defineExtension({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!model || !TENANT_MODELS.has(model)) return query(args);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const a = (args ?? {}) as Record<string, any>;

          switch (operation) {
            case "findMany":
            case "findFirst":
            case "findFirstOrThrow":
            case "count":
            case "aggregate":
            case "groupBy":
            case "updateMany":
            case "deleteMany":
              a.where = { ...(a.where ?? {}), workspaceId };
              return query(a as typeof args);

            case "create":
              a.data = { ...(a.data ?? {}), workspaceId };
              return query(a as typeof args);

            case "createMany":
            case "createManyAndReturn": {
              const data = a.data;
              a.data = Array.isArray(data)
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                ? data.map((d: Record<string, any>) => ({ ...d, workspaceId }))
                : { ...(data ?? {}), workspaceId };
              return query(a as typeof args);
            }

            case "upsert":
              // where é unique → a RLS garante o tenant; injetamos workspaceId no create.
              a.create = { ...(a.create ?? {}), workspaceId };
              return query(a as typeof args);

            default:
              // findUnique/findUniqueOrThrow/update/delete: o where é unique (não comporta
              // workspaceId composto sem @@unique). Dentro de withWorkspace a RLS escopa por
              // tenant: cross-tenant vira null (find) ou P2025/0 linhas (update/delete). Pass-through.
              return query(args);
          }
        },
      },
    },
  });
}

type TenantModelKey = Uncapitalize<(typeof TENANT_MODEL_NAMES)[number]>; // "account" | "category" | ...
type BaseScoped = ReturnType<typeof makeScopedClient>;

// Relaxa o `data` de create/createMany dos models tenant — workspaceId é injetado
// em runtime pela extension, então não deve ser exigido estaticamente.
type RelaxCreate<TDelegate extends { create: (...args: never[]) => unknown; createMany: (...args: never[]) => unknown }> =
  Omit<TDelegate, "create" | "createMany"> & {
    create<A extends { data: unknown }>(args: A): ReturnType<TDelegate["create"]>;
    createMany(args: { data: unknown; skipDuplicates?: boolean }): ReturnType<TDelegate["createMany"]>;
  };

export type ScopedPrismaClient = Omit<BaseScoped, TenantModelKey> & {
  [K in TenantModelKey]: BaseScoped[K] extends { create: unknown } ? RelaxCreate<BaseScoped[K]> : BaseScoped[K];
};

function makeScopedClient(workspaceId: string) {
  return basePrisma.$extends(tenantExtension(workspaceId));
}

/**
 * Camada (a) só (NÃO ativa GUC/RLS). Contra um DB com RLS e sem GUC, retorna 0 linhas.
 *
 * @caveat By-id ops (findUnique/update/delete) são escopadas apenas pela RLS ativa na conexão
 * (GUC `app.current_workspace_id`). Use `forWorkspace` somente dentro de uma conexão com RLS
 * ativa — prefira `withWorkspace`, que garante o GUC transaction-local.
 */
export function forWorkspace(workspaceId: string): ScopedPrismaClient {
  if (!workspaceId) throw new Error("forWorkspace: workspaceId vazio");
  return makeScopedClient(workspaceId) as unknown as ScopedPrismaClient;
}

/**
 * Padrão recomendado. Estende o client base com a tenantExtension e abre a
 * interactive transaction NO client estendido — assim as operações dentro da
 * transação carregam a extension (injeção de workspaceId) E rodam na mesma
 * conexão da GUC. O 1º statement seta a GUC transaction-local (ativa a RLS).
 * `tx.$executeRaw` não passa pela extension (só ops de modelo passam).
 */
export async function withWorkspace<T>(
  workspaceId: string,
  cb: (db: ScopedPrismaClient) => Promise<T>,
  opts?: { timeout?: number; maxWait?: number },
): Promise<T> {
  if (!workspaceId) throw new Error("withWorkspace: workspaceId vazio");
  const xprisma = makeScopedClient(workspaceId);
  return xprisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`;
      return cb(tx as unknown as ScopedPrismaClient);
    },
    { maxWait: opts?.maxWait ?? 5_000, timeout: opts?.timeout ?? 15_000 },
  );
}
