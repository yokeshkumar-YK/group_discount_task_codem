import { useState, useEffect } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

async function ensureCustomerMetafield(admin) {
  //  check if exists
  const check = await admin.graphql(`
    {
      metafieldDefinitions(first:50, ownerType:CUSTOMER){
        edges{
          node{
            id
            namespace
            key
          }
        }
      }
    }
  `);

  const checkJson = await check.json();

  const exists = checkJson.data.metafieldDefinitions.edges.find(
    (d) => d.node.namespace === "custom" && d.node.key === "customer_group",
  );
  // console.log("------------------", exists);

  //  if exists → stop
  if (exists) return exists.node.id;

  // if NOT exists → create once
  const create = await admin.graphql(`
    mutation {
      metafieldDefinitionCreate(definition:{
        name:"Customer Group Discount"
        namespace:"custom"
        key:"customer_group"
        type:"single_line_text_field"
        ownerType:CUSTOMER
      }){
        createdDefinition{ id }
        userErrors{ message }
      }
    }
  `);

  const createJson = await create.json();
  return createJson.data.metafieldDefinitionCreate.createdDefinition.id;
}

//-----------------------Loader Function------------------------------------
export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  await ensureCustomerMetafield(admin);

  // products
  const response = await admin.graphql(`
  {
    products(first:50){
      edges{
        node{
          id
          title
          totalInventory
          featuredImage{ url }
          variants(first:1){
            edges{ node{ price } }
          }
        }
      }
    }
  }`);

  const json = await response.json();

  const products = json.data.products.edges.map((p) => ({
    id: p.node.id,
    title: p.node.title,
    image: p.node.featuredImage?.url || "",
    price: p.node.variants.edges[0]?.node.price,
    stock: p.node.totalInventory,
  }));

  //  extract shop id
  const metaRes = await admin.graphql(`
  {
    shop {
      id
      metafield(namespace:"custom", key:"group_discount_config"){
        value
      }
    }
  }`);

  const metaJson = await metaRes.json();
  // save metafield

  const saved = metaJson.data.shop.metafield?.value
    ? JSON.parse(metaJson.data.shop.metafield.value)
    : [];

  return Response.json({
    products,
    shopId: metaJson.data.shop.id,
    saved,
  });
};

//--------------------------------Action Function--------------------------------------------

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);//Authenticate the rquest object 
  const form = await request.formData(); // get the formdata from the ui page 
  const shopId = form.get("shopId"); // get the shopid 
  const payload = JSON.parse(form.get("payload")); // convert the values inside the payload into js object

  // Save the metafeild 

  const res = await admin.graphql(
    `#graphql
    mutation Save($metafields:[MetafieldsSetInput!]!){
      metafieldsSet(metafields:$metafields){
        metafields { key value }
        userErrors { field message }
      }
    }`,
    {
      variables: {
        metafields: [
          {
            ownerId: shopId,
            namespace: "custom",
            key: "group_discount_config",
            type: "json",
            value: JSON.stringify(payload),
          },
        ],
      },
    },
  );

  return await res.json();
};

export default function Index() {
  const fetcher = useFetcher();
  const shopify = useAppBridge();
  const { products, shopId, saved } = useLoaderData(); //datas have to retain in the ui page 
  //-----------------------------------states for store the data
  const [Groups, setGroups] = useState(
    saved?.groups?.length ? saved.groups : [{ code: "", percent: "" }],
  );
  const [added, setAdded] = useState(saved?.excludedProducts || []);
  const [activeTab, setActiveTab] = useState("add");
  const [checked, setChecked] = useState([]);
  const [search, setSearch] = useState("");

  // ------------------------------funtions------------------

  const maxcount = 10;
  //----------add group function 
  const addGrp = () => {
    if (Groups.length < maxcount) {
      setGroups([...Groups, { code: "", percent: "" }]);
    }
    shopify.toast.show("Group Added");
  };
  //--------- remove group function 
  const removeGrp = () => {
    if (Groups.length > 1) {
      setGroups(Groups.slice(0, -1));
    }
    shopify.toast.show("Group Removed");
  };

  //-----update the value inside the feild 
  const updateGrp = (index, field, value) => {
    setGroups((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  };
  // ----------------function to mark the product 
  const toggleCheck = (id) => {
    setChecked((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
    shopify.toast.show("Product Selected");
  };
  //----------------function to add the product 

  const handleAdd = () => {
    setAdded((prev) => [...new Set([...prev, ...checked])]);
    setChecked([]);
    setActiveTab("added");
    shopify.toast.show("Products Added");
  };
  //-----------------function to remove the product 
  const removeProduct = (id) => {
    setAdded((prev) => prev.filter((p) => p !== id));
    shopify.toast.show("Product Removed");
  };
  //----------------------
  const filteredProducts = products.filter((p) =>
    p.title.toLowerCase().includes(search.toLowerCase()),
  );

  //-----------submit function 
  const handleSubmit = () => {
    fetcher.submit(
      {
        shopId,
        payload: JSON.stringify({
          groups: Groups,
          excludedProducts: added,
        }),
      },
      { method: "post" },
    );
    shopify.toast.show("Submitted");
  };

  useEffect(() => {
    if (!saved) return;

    setGroups(saved.groups || [{ code: "", percent: "" }]);
    setAdded(saved.excludedProducts || []);
  }, [saved]);

  //-----------------------------------UI Section----------------------------------------------------
  return (
    <s-page heading="Group Discount App">
      <s-section>
        <h1>Discount Configuration</h1>
        <s-paragraph>
          Group indicates the label for the Cart page Discount name you provide
          below:
        </s-paragraph>
        <s-divider></s-divider>
        <s-stack
          direction="inline"
          justifyContent="left"
          padding="small-100"
          alignItems="center"
        >
          <s-box inlineSize="325px">
            <s-heading>Group</s-heading>
          </s-box>
          <s-box inlineSize="250px">
            <s-heading>Discount % </s-heading>
          </s-box>
        </s-stack>
        {/*--------------------------- row building area--------------------------------*/}

        <s-stack direction="inline">
          {Groups.map((row, index) => (
            <s-stack key={index} direction="inline">
              <s-box padding="base" inlineSize="300px">
                <s-text-field
                  placeholder="Discount Code"
                  value={row.code}
                  onInput={(e) => updateGrp(index, "code", e.target.value)}
                />
              </s-box>

              <s-box padding="base" inlineSize="300px">
                <s-number-field
                  placeholder="00"
                  step={1}
                  min={0}
                  max={100}
                  value={row.percent}
                  onInput={(e) => updateGrp(index, "percent", e.target.value)}
                />
              </s-box>


            </s-stack>
          ))}

          <s-box padding="base" inlineSize="40px">
            <s-button tone="success" onClick={addGrp}>
              +
            </s-button>
          </s-box>

          <s-box padding="base" inlineSize="40px">
            <s-button
              tone="critical"
              onClick={removeGrp}
              disabled={Groups.length <= 1}
            >
              -
            </s-button>
          </s-box>
        </s-stack>

        {/*------------------exclude Product area ------------------------------ */}
        <s-stack direction="block">
          <s-box padding="base">
            <s-button commandFor="modal" variant="primary">
              Excluded product
            </s-button>
          </s-box>
          <s-modal id="modal" heading="Select Product">
            <s-paragraph>
              Select the Product which not undergo discount apply
            </s-paragraph>

            {/* ------------------TAB BUTTONS----------------------------------- */}
            <s-stack
              direction="inline"
              padding="base"
              justifyContent="space-evenly"
            >
              <s-button
                variant={activeTab === "add" ? "primary" : "secondary"}
                onClick={() => setActiveTab("add")}
              >
                Add Products
              </s-button>

              <s-button
                variant={activeTab === "added" ? "primary" : "secondary"}
                onClick={() => setActiveTab("added")}
              >
                Added Products
              </s-button>
            </s-stack>
            {/* ------------------Add Product Tab ----------------------------------- */}
            {activeTab === "add" && (
              <s-stack>
                <s-search-field
                  placeholder="Search items"
                  value={search}
                  onInput={(e) => setSearch(e.target.value)}
                ></s-search-field>
                {filteredProducts
                  .filter((p) => !added.includes(p.id)) // hide added items
                  .map((p) => (
                    <s-box key={p.id} padding="small">
                      <s-stack
                        direction="inline"
                        alignment="center"
                        justifyContent="space-between"
                        gap="base"
                      >
                        <s-stack
                          direction="inline"
                          alignment="center"
                          gap="base"
                        >
                          <s-checkbox
                            checked={checked.includes(p.id)}
                            onChange={() => toggleCheck(p.id)}
                          />

                          <img src={p.image} width="40" height="40" />

                          <s-stack direction="block" gap="none">
                            <s-text>{p.title}</s-text>
                            <s-text tone="subdued">{p.stock} available</s-text>
                          </s-stack>
                        </s-stack>

                        <s-text>${p.price}</s-text>
                      </s-stack>

                      <s-divider />
                    </s-box>
                  ))}
              </s-stack>
            )}
            {/* ------------------Added Products Tab ----------------------------------- */}

            {activeTab === "added" && (
              <s-stack>
                {products
                  .filter((p) => added.includes(p.id))
                  .map((p) => (
                    <s-box key={p.id} padding="small">
                      <s-stack
                        direction="inline"
                        alignment="center"
                        justifyContent="space-between"
                        gap="base"
                      >
                        <s-stack
                          direction="inline"
                          alignment="center"
                          gap="base"
                        >
                          <img src={p.image} width="40" height="40" />
                          <s-text>{p.title}</s-text>
                        </s-stack>

                        <s-button
                          tone="critical"
                          onClick={() => removeProduct(p.id)}
                        >
                          Remove
                        </s-button>
                      </s-stack>

                      <s-divider />
                    </s-box>
                  ))}
              </s-stack>
            )}
            <s-button
              slot="secondary-actions"
              commandFor="modal"
              command="--hide"
            >
              Close
            </s-button>
            <s-button
              slot="primary-action"
              variant="primary"
              onClick={handleAdd}
              disabled={checked.length === 0}
            >
              Add
            </s-button>
          </s-modal>

          {/* -----------------submit area------------------------ */}

          <p>Selected Product Will be Excluded From Discount</p>

          <s-stack padding="small-200" alignItems="center">
            <s-button type="submit" tone="success" onClick={handleSubmit}>
              submit
            </s-button>
          </s-stack>
        </s-stack>
      </s-section>
    </s-page>
  );
}
