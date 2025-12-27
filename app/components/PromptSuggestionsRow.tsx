import PromptSuggestionButton from "./PromptSuggestionButton"
const PromptSeggestionsRow = ({ onPromptClick }) => {
    const prompts = [
        "What does ERP stand for?",
        "What is ERP?",
        "The origin of ERP"
    ]
    return (
        <div className={"prompt-suggestion-row"}>
            {prompts.map((prompt, index) =>
                <PromptSuggestionButton
                    key={`suggestion-${index}`}
                    text={prompt}
                    onClick={ () => onPromptClick(prompt) }
                />
            )}
        </div>
    )
}

export default PromptSeggestionsRow;