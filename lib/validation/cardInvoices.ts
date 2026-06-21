import { z } from "zod";

export const payCardInvoiceSchema = z.object({
  invoiceId: z.string().min(1),
  fromAccountId: z.string().min(1),
});
