// Beam search over actual tile sets; whole reachable free items and harmless battles are collected.
#include <bits/stdc++.h>
using namespace std;
using Word=uint64_t;
struct Mask{
    array<Word,3> a{};
    void set(int i){ a[i/64]|=Word(1)<<(i%64); }
    bool has(int i)const{return a[i/64]>>(i%64)&1;}
    void add(const Mask &b){for(int i=0;i<3;i++)a[i]|=b.a[i];}
    int count()const{return __builtin_popcountll(a[0])+__builtin_popcountll(a[1])+__builtin_popcountll(a[2]);}
    bool operator==(const Mask& b)const{return a==b.a;}
};
static Word mix(Word x){x^=x>>30;x*=0xbf58476d1ce4e5b9ULL;x^=x>>27;x*=0x94d049bb133111ebULL;return x^(x>>31);}
struct Hash{size_t operator()(const Mask& m)const{return mix(m.a[0]+mix(m.a[1]+mix(m.a[2])));}};
constexpr int limit=160;
int n,goal,warden,typ[limit],width,checkpoint,mode,incumbent=0;
Mask nb[limit], start,items,allowedFree[60][50],seedMask;
int dmg[240][60][50],baseRank[limit];vector<int> seed;
struct State{
    Mask done,front;
    int hp=150,atk=10,def=0,ky=0,kr=0,money=0,pots=0,came=-1,chosen=-1;
    double value=0;
};
struct Parent{int prev,action;};
vector<Parent> history;
string dest;
string policy="H";
struct Purchase{int threshold,option,bonus;};
vector<Purchase> buys={{40,0,500}};
void setPolicy(const string& p){
    policy=p;buys.clear();int spent=0;
    for(char c:p){
        int option=c=='H'?0:c=='A'?1:c=='D'?2:3;
        int value=c=='H'?500+150*(spent/20):c=='K'?1:5+spent/20;
        spent+=(c=='K'?20:40);buys.push_back({spent,option,value});
    }
}
void buyAt(State&s){
    for(auto b:buys)if(b.threshold==s.money){
        if(b.option==0)s.hp+=b.bonus;else if(b.option==1)s.atk+=b.bonus;
        else if(b.option==2)s.def+=b.bonus;else s.ky+=1;
    }
}
int cost(int t,int a,int d){return t>=200?dmg[t][a][d]:0;}
void take(State&s,int i){
    int t=typ[i];s.hp-=cost(t,s.atk,s.def);
    if(t>=200){s.money++;buyAt(s);}
    else if(t==21)s.ky++;else if(t==23)s.kr++;else if(t==81)s.ky--;else if(t==83)s.kr--;
    else if(t==27)s.atk++;else if(t==28)s.def++;else if(t==35)s.atk+=5;else if(t==36)s.def+=5;
    else if(t==31){s.hp+=300;s.pots++;}
    s.done.set(i);s.front.add(nb[i]);
    for(int w=0;w<3;w++)s.front.a[w]&=~s.done.a[w];
}
void collect(State&s){
    while(true){
        int k=-1;
        for(int w=0;w<3;w++){
            Word opts=s.front.a[w]&allowedFree[s.atk][s.def].a[w];
            if(opts){k=w*64+__builtin_ctzll(opts);break;}
        }
        if(k<0)return;
        take(s,k);
    }
}
void load(){
    cin>>n>>goal;
    for(int i=0;i<n;i++){
        int len;cin>>typ[i]>>len;while(len--){int k;cin>>k;nb[i].set(k);}
        if(typ[i]<81)items.set(i);
    }
    for(int i=0;i<n;i++)if(typ[i]==222&&nb[i].has(goal))warden=i;
    int count;cin>>count;while(count--){int k;cin>>k;start.set(k);}
    cin>>count;seed.resize(count);fill(begin(baseRank),end(baseRank),999);
    for(int i=0;i<count;i++){cin>>seed[i];baseRank[seed[i]]=i;seedMask.set(seed[i]);}
    vector<array<int,4>> monsters={{201,30,20,0},{203,20,30,15},{204,50,15,15},{206,35,15,10},
                                    {207,60,70,10},{216,100,25,0},{222,600,30,0}};
    for(int a=0;a<60;a++)for(int d=0;d<50;d++){
        for(auto [t,h,b,c]:monsters)dmg[t][a][d]=a<=c?100000:(h-1)/(a-c)*max(0,b-d);
        allowedFree[a][d]=items;
        for(int i=0;i<n;i++)if(typ[i]>=200&&typ[i]!=222&&cost(typ[i],a,d)==0)allowedFree[a][d].set(i);
    }
}
void record(const State&s,int suffix,int hp){
    if(hp<=incumbent)return;
    incumbent=hp;
    vector<int> acts;if(suffix>=0)acts.push_back(suffix);
    int h=s.came;while(h>=0){acts.push_back(history[h].action);h=history[h].prev;}
    reverse(acts.begin(),acts.end());
    ofstream f(dest);f<<"{\"score\":"<<hp<<",\"policy\":\""<<policy<<"\",\"gates\":[";
    for(int i=0;i<(int)acts.size();i++)f<<(i?",":"")<<acts[i];f<<"]}\n";
    if(hp>=1721)cerr<<"best "<<hp<<" depth "<<acts.size()<<" atk/def "<<s.atk<<"/"<<s.def<<"\n";
}
void finish(const State&s){
    if(s.front.has(goal)){record(s,-1,s.hp);return;}
    if(!s.front.has(warden))return;
    int c=cost(222,s.atk,s.def);
    if(c<s.hp){State child=s;take(child,warden);record(s,warden,child.hp);}
}
double rate(const State&s,int depth){
    int loss=150+300*s.pots+(s.money>=40?500:0)-s.hp;
    int onSeed=0;for(int i=0;i<3;i++)onSeed+=__builtin_popcountll(s.done.a[i]&seedMask.a[i]);
    double atkW=mode%3==1?56:mode%3==2?27:38;
    double defW=mode%4==1?60:mode%4==2?40:51;
    double seedW=mode%5==0?8:mode%5==1?14:mode%5==2?2:mode%5==3?0:20;
    double rem=max(0.35,1.-s.money/95.);
    double gear=atkW*(min(22,s.atk)-10)+15*max(0,s.atk-22)+defW*min(15,s.def)+18*max(0,s.def-15);
    double bossCredit= s.front.has(warden)? (630-min(630,cost(222,s.atk,s.def)))*0.64 : 0;
    double life= min(s.hp,320)*0.23 + min(s.pots,3)*10 + s.pots*(mode%3==1?15:7);
    return -loss+gear*rem+bossCredit+life+min(4,s.ky)*18+s.kr*5+seedW*onSeed+min(s.money,40)*2.0
           + (mix(Hash{}(s.done)+mode*739391ull)%1000)/1000.*(mode>=5?15:1);
}
int main(int argc,char**argv){
    if(argc<6){cerr<<"search graph width checkpoint mode result.json [incumbent]\n";return 2;}
    ifstream graph(argv[1]);cin.rdbuf(graph.rdbuf());load();width=stoi(argv[2]);checkpoint=stoi(argv[3]);mode=stoi(argv[4]);dest=argv[5];
    if(argc>6)incumbent=stoi(argv[6]);
    State init;init.front=start;collect(init);
    for(int i=0;i<checkpoint;i++){
        int k=seed[i];if(init.done.has(k))continue;
        if(!init.front.has(k)||typ[k]==89||cost(typ[k],init.atk,init.def)>=init.hp||(typ[k]==81&&init.ky<=0)||(typ[k]==83&&init.kr<=0))return 3;
        take(init,k);int h=history.size();history.push_back({init.came,k});init.came=h;collect(init);
    }
    vector<State> layer{init};int searched=0;
    for(int depth=0;depth<100&&!layer.empty();depth++){
        vector<State> children; unordered_map<Mask,int,Hash> loc;loc.reserve(layer.size()*9);
        for(const State &s:layer){
            finish(s);
            for(int w=0;w<3;w++){
                for(Word options=s.front.a[w];options;options&=options-1){
                    int k=64*w+__builtin_ctzll(options),t=typ[k];
                    if(t==89||t==222||(t==81&&!s.ky)||(t==83&&!s.kr)||cost(t,s.atk,s.def)>=s.hp)continue;
                    State child=s;take(child,k);collect(child);child.chosen=k;
                    auto [it,inserted]=loc.emplace(child.done,children.size());
                    if(inserted)children.push_back(child);
                    else if(child.hp>children[it->second].hp)children[it->second]=child;
                }
            }
        }
        searched+=layer.size();
        for(auto &s:children)s.value=rate(s,depth);
        if((int)children.size()>width){
            nth_element(children.begin(),children.begin()+width,children.end(),[](const State&a,const State&b){return a.value>b.value;});
            children.resize(width);
        }
        for(auto &s:children){int h=history.size();history.push_back({s.came,s.chosen});s.came=h;}
        layer.swap(children);
    }
    cerr<<"width "<<width<<" cp "<<checkpoint<<" mode "<<mode<<" searched "<<searched<<" best "<<incumbent<<"\n";
    return 0;
}
