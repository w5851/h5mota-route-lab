// Exact DFS on the regular third-tower map. Group consecutive dependent gates before a pickup.
#define BOUNDS_ONLY
#include "proof.cpp"
struct Visit {Mask tiles;short hp=0;};
vector<Visit> cacheTable;
Mask hasItemNeighbor[limit],allEnemies,allDoors;
vector<int> pathNow;
long long visits=0,pruned=0,repeats=0;
int split=-1,branch=0,cutDepth=0,pendingUpper=0,secondsLimit=0;
chrono::steady_clock::time_point started;
bool timed=false;
bool newItems(const State&a,const State&b){
    for(int w=0;w<3;w++)if((a.done.a[w]^b.done.a[w])&items.a[w])return true;
    return false;
}
int nextBuy(int money){for(auto b:buys)if(b.threshold>money)return b.threshold;return 999;}
// Fights before the next pickup cannot cross a tile that immediately exposes an uncollected item.
// Grant all door keys and use the cheapest reachable fights; this only overestimates available gold.
bool canFund(const State&s,int needed){
    if(needed>66-s.money)return false;
    Mask seen=s.done,todo=s.front;
    int counts[240]{},money=0;
    while(true){
        int k=-1;for(int w=0;w<3;w++)if(todo.a[w]){k=w*64+__builtin_ctzll(todo.a[w]);break;}
        if(k<0)break;
        todo.a[k/64]&=~(Word(1)<<(k%64));seen.set(k);
        bool item=false;for(int w=0;w<3;w++)item|=bool(hasItemNeighbor[k].a[w]&~s.done.a[w]);
        if(item||typ[k]==89||typ[k]<81)continue;
        if(typ[k]>=200){
            int c=cost(typ[k],s.atk,s.def);
            if(c>=s.hp)continue;
            counts[typ[k]]++;money++;
        }
        for(int w=0;w<3;w++)todo.a[w]|=nb[k].a[w]&~seen.a[w];
    }
    if(money<needed)return false;
    array<pair<int,int>,7> typesCost;int count=0;
    for(int t:{201,203,204,206,207,216,222})if(counts[t])typesCost[count++]={cost(t,s.atk,s.def),counts[t]};
    sort(typesCost.begin(),typesCost.begin()+count);
    int expense=0;
    for(int j=0;j<count&&needed>0;j++){int used=min(needed,typesCost[j].second);expense+=used*typesCost[j].first;needed-=used;}
    return expense<s.hp;
}
void saveWin(const State&s){
    if(s.hp<=incumbent)return;
    incumbent=s.hp;ofstream f(dest);f<<"{\"score\":"<<s.hp<<",\"policy\":\""<<policy<<"\",\"gates\":[";
    for(int i=0;i<(int)pathNow.size();i++)f<<(i?",":"")<<pathNow[i];f<<"]}\n";
    cerr<<"win "<<s.hp<<" atk "<<s.atk<<" def "<<s.def<<" expanded "<<visits<<"\n";
}
void dfs(const State&,int);
void (*visitChild)(const State&,int)=dfs;
void chain(const State&s,Mask options,bool single,int depth){
    int price=nextBuy(s.money);
    for(int w=0;w<3;w++)for(Word bits=options.a[w];bits;bits&=bits-1){
        int k=64*w+__builtin_ctzll(bits),t=typ[k];
        if(t==89 || (t==81&&!s.ky) || (t==83&&!s.kr) || cost(t,s.atk,s.def)>=s.hp)continue;
        State child=s;take(child,k);collect(child);pathNow.push_back(k);
        if(single||k==warden||child.money>=price||newItems(s,child)){
            if(depth || split<0 || branch==split)visitChild(child,depth+1);
            if(depth==0)branch++;
        }else{
            Mask newly=child.front;
            for(int i=0;i<3;i++)newly.a[i]&=~s.front.a[i];
            chain(child,newly,false,depth);
        }
        pathNow.pop_back();
    }
}
void dfs(const State&s,int depth){
    int ub=bound(s);
    if(ub<=incumbent){pruned++;return;}
    if((cutDepth&&depth>=cutDepth)||timed){pendingUpper=max(pendingUpper,ub);return;}
    auto&entry=cacheTable[Hash{}(s.done)&(cacheTable.size()-1)];
    if(entry.hp>=s.hp&&entry.tiles==s.done){repeats++;return;}
    entry.tiles=s.done;entry.hp=s.hp;
    if(s.money>=spent && s.front.has(goal))saveWin(s);
    if(!(++visits%5000000))cerr<<"states "<<visits<<" at "<<depth<<" hp "<<s.hp<<" best "<<incumbent<<"\n";
    if(secondsLimit && !(visits%8192) && chrono::duration_cast<chrono::seconds>(chrono::steady_clock::now()-started).count()>=secondsLimit)timed=true;
    chain(s,s.front,canFund(s,nextBuy(s.money)-s.money),depth);
}
#ifndef EXACT_LIBRARY
int main(int argc,char**argv){
    if(argc<6)return 2;
    ifstream graph(argv[1]);cin.rdbuf(graph.rdbuf());load();setPolicy(argv[3]);prepare(argv[2]);
    incumbent=stoi(argv[4]);int original=incumbent;dest=argv[5];
    int bits=argc>6?stoi(argv[6]):21;
    secondsLimit=argc>7?stoi(argv[7]):0;
    cutDepth=argc>8?stoi(argv[8]):0;
    split=argc>9?stoi(argv[9]):-1;
    cacheTable.resize(size_t(1)<<bits);
    for(int k=0;k<n;k++)for(int w=0;w<3;w++)hasItemNeighbor[k].a[w]=items.a[w]&nb[k].a[w];
    State init;init.front=start;collect(init);
    started=chrono::steady_clock::now();dfs(init,0);
    int upper=max(incumbent,pendingUpper);
    cerr<<"policy "<<policy<<" branch "<<split<<"/"<<branch<<" expanded "<<visits<<" pruned "<<pruned<<" dominated "<<repeats
        <<" best "<<incumbent<<" upper "<<upper<<"\n";
    ofstream f(dest+".bounds.json");
    f<<"{\"policy\":\""<<policy<<"\",\"split\":"<<split<<",\"branches\":"<<branch<<",\"expanded\":"<<visits
      <<",\"pruned\":"<<pruned<<",\"dominated\":"<<repeats<<",\"initialIncumbent\":"<<original
      <<",\"incumbent\":"<<incumbent<<",\"upper\":"<<upper<<",\"pendingUpper\":"<<pendingUpper<<",\"timed\":"<<(timed?"true":"false")<<"}\n";
}
#endif
