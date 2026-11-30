#!/usr/bin/env python3
"""Gera o atalho "FINORA · Compras Apple Pay" (public/FINORA-Apple-Pay.shortcut).

- Não leva nenhum dado pessoal: ao instalar, o iPhone pede o código do aparelho (Pergunta de importação).
- Envia Valor, Comerciante e Cartão da compra (gatilho "Transação" da Carteira) para o registro automático.
- Precisa ser assinado no Mac: `shortcuts sign --mode anyone` (feito por `npm run atalho`).
Os nomes das propriedades (Amount, Merchant, Card or Pass) foram conferidos num atalho público que usa o mesmo gatilho.
"""
import plistlib, sys

ENDPOINT = 'https://gxildxfyiawegjqesdyq.supabase.co/functions/v1/registro-automatico'
OBJ = '￼'  # marcador de variável dentro do texto
TEXT_UUID = 'C0D1F1A0-0000-4000-8000-000000000001'
URL_UUID = 'C0D1F1A0-0000-4000-8000-000000000002'

def token(s, attachments=None):
    v = {'string': s}
    if attachments: v['attachmentsByRange'] = attachments
    return {'Value': v, 'WFSerializationType': 'WFTextTokenString'}

def prop(name):
    return token(OBJ, {'{0, 1}': {'Type': 'ExtensionInput', 'Aggrandizements': [{'Type': 'WFPropertyVariableAggrandizement', 'PropertyName': name}]}})

def item(key, value):
    return {'WFItemType': 0, 'WFKey': token(key), 'WFValue': value}

workflow = {
    'WFWorkflowClientVersion': '4528.0.4.3',
    'WFWorkflowMinimumClientVersion': 900,
    'WFWorkflowMinimumClientVersionString': '900',
    'WFWorkflowIcon': {'WFWorkflowIconStartColor': 4292093695, 'WFWorkflowIconGlyphNumber': 61440},
    'WFWorkflowHasShortcutInputVariables': True,
    'WFWorkflowHasOutputFallback': False,
    'WFWorkflowOutputContentItemClasses': [],
    'WFWorkflowTypes': [],
    'WFQuickActionSurfaces': [],
    'WFWorkflowInputContentItemClasses': [
        'WFAppContentItem', 'WFAppStoreAppContentItem', 'WFArticleContentItem', 'WFContactContentItem', 'WFDateContentItem',
        'WFEmailAddressContentItem', 'WFFolderContentItem', 'WFGenericFileContentItem', 'WFImageContentItem', 'WFiTunesProductContentItem',
        'WFLocationContentItem', 'WFDCMapsLinkContentItem', 'WFAVAssetContentItem', 'WFPDFContentItem', 'WFPhoneNumberContentItem',
        'WFRichTextContentItem', 'WFSafariWebPageContentItem', 'WFStringContentItem', 'WFURLContentItem',
    ],
    'WFWorkflowImportQuestions': [{
        'ActionIndex': 1, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '',
        'Text': 'Cole aqui o código do aparelho do FINORA (começa com fin_). Ele fica só neste iPhone.',
    }],
    'WFWorkflowActions': [
        {'WFWorkflowActionIdentifier': 'is.workflow.actions.comment', 'WFWorkflowActionParameters': {
            'WFCommentActionText': 'FINORA · registra no seu extrato cada compra feita com Apple Pay. Use numa automação "Transação" (Carteira) com "Executar Imediatamente". Para parar: pause o aparelho no FINORA ou apague a automação.'}},
        {'WFWorkflowActionIdentifier': 'is.workflow.actions.gettext', 'WFWorkflowActionParameters': {
            'UUID': TEXT_UUID, 'WFTextActionText': ''}},
        {'WFWorkflowActionIdentifier': 'is.workflow.actions.downloadurl', 'WFWorkflowActionParameters': {
            'UUID': URL_UUID,
            'WFURL': ENDPOINT,
            'WFHTTPMethod': 'POST',
            'ShowHeaders': True,
            'WFHTTPHeaders': {'Value': {'WFDictionaryFieldValueItems': [
                item('Authorization', token('Bearer ' + OBJ, {'{7, 1}': {'Type': 'ActionOutput', 'OutputUUID': TEXT_UUID, 'OutputName': 'Texto'}})),
            ]}, 'WFSerializationType': 'WFDictionaryFieldValue'},
            'WFHTTPBodyType': 'JSON',
            'WFJSONValues': {'Value': {'WFDictionaryFieldValueItems': [
                item('amount', prop('Amount')),
                item('merchant', prop('Merchant')),
                item('card', prop('Card or Pass')),
            ]}, 'WFSerializationType': 'WFDictionaryFieldValue'},
        }},
    ],
}

out = sys.argv[1] if len(sys.argv) > 1 else 'FINORA-Apple-Pay.unsigned.shortcut'
with open(out, 'wb') as f:
    plistlib.dump(workflow, f, fmt=plistlib.FMT_BINARY)
print('gerado', out)
