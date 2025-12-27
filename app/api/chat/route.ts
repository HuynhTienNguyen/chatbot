import type { UIMessage, TextPart } from "ai"
import { convertToModelMessages, streamText, embed } from "ai"
import { openai } from "@ai-sdk/openai"
import { DataAPIClient } from "@datastax/astra-db-ts"

const getEnv = (key: string): string => {
    const value = process.env[key]
    if (!value) throw new Error(`❌ Missing environment variable: ${key}`)
    return value
}

const client = new DataAPIClient(getEnv("ASTRA_DB_APPLICATION_TOKEN"))
const db = client.db(getEnv("ASTRA_DB_API_ENDPOINT"), {
    namespace: getEnv("ASTRA_DB_NAMESPACE")
})

export async function POST(req: Request) {
    try {
        const { messages }: { messages: UIMessage[] } = await req.json()

        // 1) Lấy text user cuối
        const lastMessage = messages[messages.length - 1]
        const latestText = lastMessage.parts
            .filter((p): p is TextPart => p.type === "text")
            .map(p => p.text)
            .join(" ")

        // 2) Embedding đúng API (ai.embed)
        const { embedding: queryVec } = await embed({
            model: openai.embedding("text-embedding-3-small"),
            value: latestText
        })

        // 3) Lấy context từ Astra DB
        let docContext = ""
        try {
            const coll = await db.collection(getEnv("ASTRA_DB_COLLECTION"))
            const cursor = coll.find({}, { sort: { $vector: queryVec }, limit: 10 })
            const docs = await cursor.toArray()
            docContext = docs.map(d => d.text).join("\n")
        } catch (err) {
            console.error("DB search error:", err)
        }

        // 4) Tạo system UIMessage với parts đúng chuẩn
        const systemUIMessage: UIMessage = {
            id: crypto.randomUUID(),
            role: "system",
            parts: [
                {
                    type: "text",
                    text: `You are an AI assistant who knows ERP.
                            Use context below if needed:
                            -------------
                            CONTEXT BEGIN
                            ${docContext}
                            CONTEXT END
                            -------------
                            QUESTION: ${latestText}`
                }
            ]
        }

        // 5) Convert UIMessage[] → ModelMessage[]
        const modelMessages = await convertToModelMessages([
            systemUIMessage,
            ...messages
        ])

        // 6) Stream response
        const result = streamText({
            model: openai("gpt-5-nano"),
            messages: modelMessages
        })

        return result.toUIMessageStreamResponse()
    } catch (err) {
        console.error("Route error:", err)
        return new Response("Internal Server Error", { status: 500 })
    }
}
