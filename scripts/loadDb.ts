import { DataAPIClient } from "@datastax/astra-db-ts"
import { PuppeteerWebBaseLoader } from "@langchain/community/document_loaders/web/puppeteer"
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters"
import OpenAI from "openai"
import "dotenv/config"
// import puppeteer from "puppeteer"

type SimilarityMetric = "dot_product" | "cosine" | "euclidean"

/**
 * =========================
 * ENV VALIDATION (FAIL FAST)
 * =========================
 */
const getEnv = (key: string): string => {
    const value = process.env[key]
    if (!value) {
        throw new Error(`❌ Missing environment variable: ${key}`)
    }
    return value
}

const ASTRA_DB_NAMESPACE = getEnv("ASTRA_DB_NAMESPACE")
const ASTRA_DB_COLLECTION = getEnv("ASTRA_DB_COLLECTION")
const ASTRA_DB_API_ENDPOINT = getEnv("ASTRA_DB_API_ENDPOINT")
const ASTRA_DB_APPLICATION_TOKEN = getEnv("ASTRA_DB_APPLICATION_TOKEN")
const OPENAI_API_KEY = getEnv("OPENAI_API_KEY")

/**
 * =========================
 * CLIENT SETUP
 * =========================
 */
const openai = new OpenAI({
    apiKey: OPENAI_API_KEY
})

const client = new DataAPIClient(ASTRA_DB_APPLICATION_TOKEN)
const db = client.db(ASTRA_DB_API_ENDPOINT, {
    namespace: ASTRA_DB_NAMESPACE
})

/**
 * =========================
 * DATA CONFIG
 * =========================
 */
const chatbotData = [
    "https://en.wikipedia.org/wiki/Enterprise_resource_planning"
]

const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 512,
    chunkOverlap: 100
})

/**
 * =========================
 * DB OPERATIONS
 * =========================
 */
const createCollection = async (
    similarityMetric: SimilarityMetric = "dot_product"
) => {
    const res = await db.createCollection(ASTRA_DB_COLLECTION, {
        vector: {
            dimension: 1536,
            metric: similarityMetric
        }
    })
    console.log(res)
}

const loadSampleData = async () => {
    const collection = await db.collection(ASTRA_DB_COLLECTION)

    for (const url of chatbotData) {
        const content = await scrapePage(url)
        const chunks = await splitter.splitText(content)

        for (const chunk of chunks) {
            const embedding = await openai.embeddings.create({
                model: "text-embedding-3-small",
                input: chunk,
                encoding_format: "float"
            })

            const vector = embedding.data[0].embedding

            const res = await collection.insertOne({
                $vector: vector,
                text: chunk
            })

            console.log(res)
        }
    }
}

/**
 * =========================
 * WEB SCRAPING
 * =========================
 */
const scrapePage = async (url: string): Promise<string> => {
        const loader = new PuppeteerWebBaseLoader(url, {
            launchOptions: {
                headless: true
            },
            gotoOptions: {
                waitUntil: "domcontentloaded"
            },
            evaluate: async (page, browser) => {
                const result = await page.evaluate(() => document.body.innerHTML)
                await browser.close()
                return result
            }
        })

        return (await loader.scrape())?.replace(/<[^>]*>?/gm, "") ?? ""
    }

    /**
     * =========================
     * ENTRY POINT
     * =========================
     */
;(async () => {
    try {
        await createCollection()
        await loadSampleData()
        console.log("✅ Load DB completed successfully")
        process.exit(0)
    } catch (error) {
        console.error("❌ Load DB failed")
        if (error instanceof Error) {
            console.error(error.message)
            console.error(error.stack)
        } else {
            console.error(error)
        }
        process.exit(1)
    }
})()
