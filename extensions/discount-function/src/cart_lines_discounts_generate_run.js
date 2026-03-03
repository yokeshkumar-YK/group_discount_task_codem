import { OrderDiscountSelectionStrategy } from "../generated/api";

/**
 * @typedef {import("../generated/api").CartInput} RunInput
 * @typedef {import("../generated/api").CartLinesDiscountsGenerateRunResult} CartLinesDiscountsGenerateRunResult
 */

/**
 * @param {RunInput} input
 * @returns {CartLinesDiscountsGenerateRunResult}
 */
export function cartLinesDiscountsGenerateRun(input) {
  // read the shop metfield
  const customerGroup = input.cart?.buyerIdentity?.customer?.metafield?.value;
  if (!customerGroup) {
    return { operations: [] };
  }
  // Read App metafield config
  const raw = input.shop?.metafield?.value;
  const config = raw ? JSON.parse(raw) : null;
  if (!config || !config.groups) {
    return { operations: [] };
  }

  // -----------Find matching group-----------
  const groupRule = config.groups.find(
    (g) => g.code.trim() === customerGroup.trim(), // match the grps from metafield and
  );

  if (!groupRule) {
    return { operations: [] };
  }

  const discountPercent = Number(groupRule.percent);
  const excludedProducts = config.excludedProducts || [];

  // -----------Eligible cart lines------------
  const targets = input.cart.lines
    .filter((line) => !excludedProducts.includes(line.merchandise.product.id))
    .map((line) => ({
      cartLineId: line.id,
    }));

  if (!targets.length) {
    return { operations: [] };
  }

  // ---------Return the discount-----------
  return {
    operations: [
      {
        orderDiscountsAdd: {
          selectionStrategy: OrderDiscountSelectionStrategy.First,
          candidates: [
            {
              targets: [
                {
                  orderSubtotal: {
                    excludedCartLineIds: excludedProducts,
                  },
                },
              ],
              value: {
                percentage: {
                  value: String(discountPercent),
                },
              },
              message: `${discountPercent}% Group Discount`,
            },
          ],
        },
      },
    ],
  };
}
