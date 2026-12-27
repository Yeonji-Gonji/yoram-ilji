import type { PortfolioItem } from '@/types/portfolio.type';

const item: PortfolioItem = {
  "id": "ai-search-visibility-dashboard",
  "title": "AI 검색 노출 분석 대시보드",
  "subtitle": "웹 앱과 쇼피파이 앱이 함께 쓰는 공통 대시보드와 AI 초안의 스토어 반영",
  "description": "ChatGPT·Gemini·Perplexity 답변에 브랜드가 노출되는 비율을 매주 측정하는 AI 검색 노출 분석 서비스의 고객 대시보드입니다. 웹 앱과 쇼피파이 앱이 함께 쓰는 공통 대시보드를 개발했고, 스토어의 빈 SEO 항목에 AI 초안을 생성해 운영자 승인 후 반영하는 기능을 만들었습니다.",
  "category": "development",
  "period": "2026.11 - 웹 앱 운영 중 · 쇼피파이 앱 출시 준비 중",
  "role": "대시보드 · 쇼피파이 앱 개발",
  "team": "주식회사 업폴 (Upfall)",
  "skills": [
    "Next.js 16",
    "React 19",
    "TypeScript",
    "Tailwind CSS 4",
    "Shopify App Bridge",
    "Keycloak"
  ],
  "metrics": [
    "웹 앱과 쇼피파이 앱 2종, 채널 3곳이 화면 한 벌을 함께 쓰는 공통 대시보드",
    "AI 초안은 운영자가 승인한 항목만 스토어에 반영 · 되돌리기 지원",
    "저장 직전 최신 값 비교로 운영자가 고친 내용 덮어쓰기 방지",
    "확장 번들 한도 64KB 제약을 iframe 임베디드 앱 전환으로 해소",
    "20초 안팎 걸리던 스토어 진단을 서버에 저장해 최근 결과 즉시 표시",
    "Keycloak 기반 통합 로그인을 웹과 쇼피파이 앱에 연동"
  ],
  "thumbnail": "/portfolio/ai-search-visibility-dashboard/cover.webp",
  "coverImage": "/portfolio/ai-search-visibility-dashboard/cover.webp",
  "coverWidth": 1600,
  "coverHeight": 900,
  "color": "#6b6864",
  "featured": false,
  "blocks": [
    {
      "type": "callout",
      "text": [
        {
          "text": "같은 측정 결과를 세 채널에서 보여 주면서, 스토어의 값을 바꾸는 기능이 운영자가 직접 고친 내용을 덮어쓰지 않게 하는 일이 중심이었습니다."
        }
      ],
      "icon": "📊"
    },
    {
      "type": "heading",
      "level": 2,
      "text": [
        {
          "text": "배경"
        }
      ]
    },
    {
      "type": "paragraph",
      "text": [
        {
          "text": "ChatGPT·Gemini·Perplexity 같은 AI의 답변에 브랜드가 얼마나 노출되는지를 매주 측정하는 AI 검색 노출 분석 서비스입니다. 측정 결과를 고객에게 보여 주는 대시보드와, 같은 기능을 쇼피파이 스토어 관리자 안에서 쓰는 쇼피파이 앱을 개발하고 있습니다."
        }
      ]
    },
    {
      "type": "paragraph",
      "text": [
        {
          "text": "같은 측정 결과를 웹 앱, 쇼피파이 공개 앱, 고객사 전용 앱에서 보여 줘야 했습니다. 스토어의 값을 수정하는 기능에는 "
        },
        {
          "text": "운영자가 직접 바꾼 내용을 덮어쓸 위험",
          "bold": true
        },
        {
          "text": "이 있었습니다."
        }
      ]
    },
    {
      "type": "paragraph",
      "text": [
        {
          "text": "담당 영역은 "
        },
        {
          "text": "대시보드 화면과 채널 설정 · 쇼피파이 앱 화면 · 스토어 진단·초안·반영 기능 · 웹 앱 배포 방식 전환",
          "bold": true
        },
        {
          "text": "입니다."
        }
      ]
    },
    {
      "type": "heading",
      "level": 2,
      "text": [
        {
          "text": "공통 대시보드: 채널 3곳이 화면 한 벌을 공유"
        }
      ]
    },
    {
      "type": "paragraph",
      "text": [
        {
          "text": "채널마다 화면을 따로 만들지 않고 대시보드 화면은 한 벌만 둡니다. 채널에 따라 달라지는 부분만 설정으로 분리해, 화면을 고치면 세 채널에 함께 반영됩니다."
        }
      ]
    },
    {
      "type": "list",
      "ordered": false,
      "items": [
        {
          "text": [
            {
              "text": "공통으로 쓰는 것",
              "bold": true
            },
            {
              "text": ": 측정 결과를 보여 주는 대시보드 화면 전체"
            }
          ]
        },
        {
          "text": [
            {
              "text": "채널별 설정으로 나눈 것",
              "bold": true
            },
            {
              "text": ": 메뉴 구성, 첫 페이지, 가릴 화면, 인증 방식"
            }
          ]
        }
      ]
    },
    {
      "type": "image",
      "src": "/portfolio/ai-search-visibility-dashboard/dashboard.webp",
      "width": 1600,
      "height": 1198,
      "caption": "웹 앱 대시보드. 가상 브랜드와 예시 데이터로 캡처한 화면입니다."
    },
    {
      "type": "heading",
      "level": 2,
      "text": [
        {
          "text": "AI 초안의 스토어 반영: 승인한 항목만, 덮어쓰지 않게"
        }
      ]
    },
    {
      "type": "paragraph",
      "text": [
        {
          "text": "스토어를 진단해 비어 있는 SEO 항목을 찾고, 항목별로 AI 초안을 만들어 운영자가 승인한 항목만 스토어에 반영합니다. 과정은 다음 순서로 진행됩니다."
        }
      ]
    },
    {
      "type": "list",
      "ordered": true,
      "items": [
        {
          "text": [
            {
              "text": "스토어 진단",
              "bold": true
            },
            {
              "text": ": 비어 있는 SEO 항목을 확인합니다."
            }
          ]
        },
        {
          "text": [
            {
              "text": "AI 초안 생성",
              "bold": true
            },
            {
              "text": ": 항목별로 초안을 제안합니다."
            }
          ]
        },
        {
          "text": [
            {
              "text": "검토와 승인",
              "bold": true
            },
            {
              "text": ": 운영자가 반영할 항목을 하나씩 고릅니다."
            }
          ]
        },
        {
          "text": [
            {
              "text": "최신 값 비교",
              "bold": true
            },
            {
              "text": ": 저장 직전에 스토어의 값을 다시 읽어 초안을 만들 때 읽은 값과 비교합니다."
            }
          ]
        },
        {
          "text": [
            {
              "text": "스토어 반영",
              "bold": true
            },
            {
              "text": ": 그사이 바뀌지 않은 항목만 반영하고, 바뀐 항목은 운영자가 고친 내용을 그대로 둡니다."
            }
          ]
        }
      ]
    },
    {
      "type": "list",
      "ordered": false,
      "items": [
        {
          "text": [
            {
              "text": "반영 확인",
              "bold": true
            },
            {
              "text": ": 쓴 뒤에 다시 읽어 저장된 값을 확인합니다. 응답을 받지 못한 요청은 다시 보내지 않고 읽은 값으로 판정합니다."
            }
          ]
        },
        {
          "text": [
            {
              "text": "되돌리기",
              "bold": true
            },
            {
              "text": ": 반영한 항목은 같은 절차로 되돌릴 수 있습니다."
            }
          ]
        },
        {
          "text": [
            {
              "text": "초안 횟수 제한",
              "bold": true
            },
            {
              "text": ": 초안 생성은 고객 한 곳당 하루 5회로 제한하고, 실패한 초안은 세지 않습니다."
            }
          ]
        }
      ]
    },
    {
      "type": "heading",
      "level": 2,
      "text": [
        {
          "text": "임베디드 앱 전환과 진단 결과 저장"
        }
      ]
    },
    {
      "type": "list",
      "ordered": false,
      "items": [
        {
          "text": [
            {
              "text": "임베디드 앱 전환",
              "bold": true
            },
            {
              "text": ": 쇼피파이 확장 방식은 번들 한도가 64KB여서 용량을 줄여도 기능을 더 넣기 어려웠습니다. iframe 임베디드 앱으로 바꿔 서버가 화면을 내려주게 했습니다."
            }
          ]
        },
        {
          "text": [
            {
              "text": "진단 결과 저장",
              "bold": true
            },
            {
              "text": ": 브라우저에서 20초 안팎 걸리던 스토어 진단은 결과를 서버에 저장하고, 화면을 열면 최근 결과를 바로 보여 줍니다."
            }
          ]
        }
      ]
    },
    {
      "type": "heading",
      "level": 2,
      "text": [
        {
          "text": "통합 로그인과 배포"
        }
      ]
    },
    {
      "type": "list",
      "ordered": false,
      "items": [
        {
          "text": [
            {
              "text": "통합 로그인 연동",
              "bold": true
            },
            {
              "text": ": Keycloak 기반 로그인을 웹과 쇼피파이 앱에 연동했습니다."
            }
          ]
        },
        {
          "text": [
            {
              "text": "블루그린 배포",
              "bold": true
            },
            {
              "text": ": 새 버전이 헬스체크를 통과한 뒤에만 트래픽을 넘기고, 실패하면 서비스 중인 버전을 그대로 둡니다."
            }
          ]
        }
      ]
    },
    {
      "type": "heading",
      "level": 2,
      "text": [
        {
          "text": "결과"
        }
      ]
    },
    {
      "type": "paragraph",
      "text": [
        {
          "text": "웹 앱은 운영 중입니다. 쇼피파이 앱은 개발 스토어에서 초안 생성, 반영, 되돌리기를 확인했고 출시를 준비하고 있습니다."
        }
      ]
    }
  ]
};

export default item;
